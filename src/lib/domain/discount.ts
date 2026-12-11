/**
 * Descuento manual del pedido (lógica pura, sin I/O).
 *
 * - Se aplica DESPUÉS de las promociones por línea, sobre el subtotal ya promocionado
 *   (subtotal - promociones). Las reglas de promociones y el IVA único no cambian.
 * - Modos: porcentaje en puntos básicos enteros (1000 = 10 %, half-up sobre la base) o monto fijo
 *   en centavos. Nunca pasa del 100 % ni deja la base negativa: un monto mayor a la base se rechaza
 *   (no se recorta en silencio).
 * - Motivo obligatorio: 3 a 120 caracteres (sin contar espacios de los extremos).
 * - Prorrateo entre líneas por MAYOR RESTO, ponderado por el total de cada línea tras promociones:
 *   cuota_i = floor(monto * peso_i / suma_pesos); los centavos sobrantes se reparten de a uno a las
 *   líneas con mayor resto (empate: la de menor índice). La suma es exacta al centavo y ninguna
 *   línea recibe más que su propio peso.
 * - Tope del cajero (`discount_max_bps`): en % cuenta el porcentaje; en monto se compara contra el
 *   porcentaje equivalente de la base promocionada con enteros (monto*10000 <= tope*base).
 */
import { DomainError } from './errors';
import { mulBps } from './money';

export const MANUAL_DISCOUNT_REASON_MIN = 3;
export const MANUAL_DISCOUNT_REASON_MAX = 120;
/** Tope por defecto del cajero cuando el ajuste `discount_max_bps` no existe: 10 %. */
export const DEFAULT_DISCOUNT_MAX_BPS = 1000;
export const MAX_DISCOUNT_BPS = 10000;

export type ManualDiscountInput =
  | { kind: 'percent'; bps: number; reason: string }
  | { kind: 'amount'; cents: number; reason: string };

export type ResolvedManualDiscount = {
  /** Descuento en centavos ya calculado sobre la base promocionada. */
  cents: number;
  /** Puntos básicos pedidos (solo en modo porcentaje; null en monto fijo). */
  bps: number | null;
  reason: string;
};

export function normalizeDiscountReason(reason: unknown): string {
  const r = typeof reason === 'string' ? reason.trim() : '';
  if (r.length < MANUAL_DISCOUNT_REASON_MIN || r.length > MANUAL_DISCOUNT_REASON_MAX) {
    throw new DomainError(
      'DESCUENTO_MOTIVO_REQUERIDO',
      `El motivo del descuento es obligatorio (${MANUAL_DISCOUNT_REASON_MIN} a ${MANUAL_DISCOUNT_REASON_MAX} caracteres).`,
    );
  }
  return r;
}

/** Valida el descuento y calcula su monto sobre `promotedSubtotalCents` (subtotal - promociones). */
export function resolveManualDiscount(input: ManualDiscountInput, promotedSubtotalCents: number): ResolvedManualDiscount {
  if (!input || typeof input !== 'object') {
    throw new DomainError('DESCUENTO_INVALIDO', 'Descuento inválido.');
  }
  const reason = normalizeDiscountReason(input.reason);
  if (!Number.isSafeInteger(promotedSubtotalCents) || promotedSubtotalCents < 0) {
    throw new DomainError('MONTO_INVALIDO', 'La base del descuento es inválida.');
  }
  if (input.kind === 'percent') {
    if (!Number.isSafeInteger(input.bps) || input.bps < 1 || input.bps > MAX_DISCOUNT_BPS) {
      throw new DomainError('DESCUENTO_INVALIDO', 'El porcentaje de descuento debe estar entre 0,01 % y 100 %.');
    }
    const cents = mulBps(promotedSubtotalCents, input.bps);
    if (cents < 1) {
      throw new DomainError('DESCUENTO_INVALIDO', 'El descuento resulta en $0,00: no hay nada que descontar.');
    }
    return { cents, bps: input.bps, reason };
  }
  if (input.kind === 'amount') {
    if (!Number.isSafeInteger(input.cents) || input.cents < 1) {
      throw new DomainError('DESCUENTO_INVALIDO', 'El descuento debe ser un monto mayor a $0,00.');
    }
    if (input.cents > promotedSubtotalCents) {
      throw new DomainError('DESCUENTO_EXCEDE_BASE', 'El descuento no puede superar el subtotal del pedido tras las promociones.');
    }
    return { cents: input.cents, bps: null, reason };
  }
  throw new DomainError('DESCUENTO_INVALIDO', 'Tipo de descuento desconocido.');
}

/**
 * Reparte `amount` centavos entre `weights` (enteros >= 0) por mayor resto. La suma es EXACTA.
 * Requiere 0 <= amount <= suma(weights).
 */
export function prorateCents(amount: number, weights: readonly number[]): number[] {
  if (!Number.isSafeInteger(amount) || amount < 0 || weights.some((w) => !Number.isSafeInteger(w) || w < 0)) {
    throw new DomainError('MONTO_INVALIDO', 'Montos inválidos para prorratear.');
  }
  const total = weights.reduce((a, w) => a + w, 0);
  if (amount > total) {
    throw new DomainError('DESCUENTO_EXCEDE_BASE', 'El descuento no puede superar la base a prorratear.');
  }
  if (amount === 0) return weights.map(() => 0);

  // BigInt: monto * peso puede pasar de 2^53 con montos grandes.
  const A = BigInt(amount);
  const W = BigInt(total);
  const shares = weights.map((w) => (A * BigInt(w)) / W);
  const rems = weights.map((w) => (A * BigInt(w)) % W);
  let leftover = amount - shares.reduce((a, s) => a + Number(s), 0);
  const order = weights
    .map((_, i) => i)
    .sort((a, b) => (rems[a] === rems[b] ? a - b : rems[a] > rems[b] ? -1 : 1));
  const out = shares.map(Number);
  for (const i of order) {
    if (leftover <= 0) break;
    out[i] += 1;
    leftover -= 1;
  }
  return out;
}

/** Rechaza un descuento por encima del tope del cajero (`capBps`). El administrador no pasa por aquí. */
export function assertWithinCashierCap(
  input: ManualDiscountInput,
  promotedSubtotalCents: number,
  capBps: number,
): void {
  if (!Number.isSafeInteger(capBps) || capBps < 0 || capBps > MAX_DISCOUNT_BPS) {
    throw new DomainError('CONFIG_INVALIDA', 'El tope de descuento del cajero es inválido.');
  }
  const tooMuch = () =>
    new DomainError(
      'DESCUENTO_EXCEDE_TOPE',
      `El descuento supera el máximo permitido al cajero (${formatBps(capBps)}). Pida a un administrador que lo aplique.`,
    );
  if (input.kind === 'percent') {
    if (input.bps > capBps) throw tooMuch();
    return;
  }
  if (input.cents * MAX_DISCOUNT_BPS > capBps * promotedSubtotalCents) throw tooMuch();
}

/** 1000 → "10 %", 1250 → "12,5 %". */
export function formatBps(bps: number): string {
  const whole = Math.floor(bps / 100);
  const frac = String(bps % 100).padStart(2, '0').replace(/0+$/, '');
  return `${frac ? `${whole},${frac}` : whole} %`;
}
