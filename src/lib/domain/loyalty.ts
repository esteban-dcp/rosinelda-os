/**
 * Programa de puntos "cada N compras, un helado gratis" (lógica pura, sin I/O).
 *
 * - Solo acumulan los clientes identificados; "Consumidor final" ni acumula ni canjea.
 * - Una compra = una venta `completada` del cliente (las anuladas no cuentan).
 * - Contador DERIVADO (nunca guardado): ganados = floor(compras / N); disponibles =
 *   max(0, ganados - canjes activos). Un canje está activo mientras su venta siga completada: si esa
 *   venta se anula, el premio vuelve a estar disponible. Si anular una compra anterior deja los
 *   disponibles en negativo (ya se había canjeado ese premio), se acota a 0 (sin clawback).
 * - Premio: UNA unidad de UNA línea elegible del pedido (categorías copa, cono o sabor). Su valor es
 *   min(precio neto de una unidad tras promoción, tope); el neto unitario se redondea hacia abajo
 *   para no regalar nunca más que lo que vale esa unidad.
 */
import { DomainError } from './errors';

export const LOYALTY_DEFAULT_EVERY = 10;
export const LOYALTY_EVERY_MIN = 2;
export const LOYALTY_EVERY_MAX = 50;
/** Tope por defecto del premio: $4,50. */
export const LOYALTY_DEFAULT_CAP_CENTS = 450;
/** Tope máximo aceptado en Ajustes: $9.999,99 (evita desbordes; 4 dígitos en dólares). */
export const LOYALTY_CAP_MAX_CENTS = 999_999;

/** Documento del cliente genérico que no acumula ni canjea. */
export const CONSUMIDOR_FINAL_DOC = '9999999999999';

/** Tipos de categoría cuyo producto puede regalarse con el premio. */
export const LOYALTY_ELIGIBLE_KINDS = ['copa', 'cono', 'sabor'] as const;

export function isLoyaltyEligibleKind(kind: string | null | undefined): boolean {
  return (LOYALTY_ELIGIBLE_KINDS as readonly string[]).includes(kind ?? '');
}

export function isConsumidorFinal(c: { docType: string; docNumber: string }): boolean {
  return c.docType === 'ruc' && c.docNumber === CONSUMIDOR_FINAL_DOC;
}

export type LoyaltyProgress = {
  /** Ventas completadas del cliente. */
  purchases: number;
  every: number;
  /** floor(compras / N). */
  earned: number;
  /** Canjes activos (su venta sigue completada). */
  redeemed: number;
  /** max(0, ganados - canjes activos). */
  available: number;
  /** Compras que faltan para el próximo premio (1..N; N justo después de ganar uno). */
  toNext: number;
  /** Posición dentro del ciclo actual (compras mod N), para el anillo de progreso. */
  cycle: number;
};

export function loyaltyProgress(purchases: number, redeemedActive: number, every: number): LoyaltyProgress {
  if (!Number.isSafeInteger(every) || every < LOYALTY_EVERY_MIN || every > LOYALTY_EVERY_MAX) {
    throw new DomainError('CONFIG_INVALIDA', 'La cantidad de compras por premio es inválida.');
  }
  if (!Number.isSafeInteger(purchases) || purchases < 0 || !Number.isSafeInteger(redeemedActive) || redeemedActive < 0) {
    throw new DomainError('MONTO_INVALIDO', 'Contadores de fidelidad inválidos.');
  }
  const earned = Math.floor(purchases / every);
  const cycle = purchases % every;
  return {
    purchases,
    every,
    earned,
    redeemed: redeemedActive,
    available: Math.max(0, earned - redeemedActive),
    toNext: every - cycle,
    cycle,
  };
}

/** Valor del premio: min(neto de una unidad tras promoción, tope). Neto unitario = floor(neto de la línea / cantidad). */
export function loyaltyRewardCents(lineNetCents: number, qty: number, capCents: number): number {
  if (!Number.isSafeInteger(lineNetCents) || lineNetCents < 0 || !Number.isSafeInteger(qty) || qty < 1) {
    throw new DomainError('MONTO_INVALIDO', 'Línea inválida para el premio de fidelidad.');
  }
  if (!Number.isSafeInteger(capCents) || capCents < 0) {
    throw new DomainError('CONFIG_INVALIDA', 'El tope del premio de fidelidad es inválido.');
  }
  const unitNet = (lineNetCents - (lineNetCents % qty)) / qty;
  return Math.min(unitNet, capCents);
}

export type LoyaltyConfig = { enabled: boolean; every: number; capCents: number };

/**
 * Lee la configuración de `settings` (clave → texto). Ausente = valor por defecto. Con `strict`, un valor
 * presente pero inválido lanza CONFIG_INVALIDA (al vender); sin `strict` cae al defecto (al mostrar).
 */
export function parseLoyaltyConfig(map: ReadonlyMap<string, string>, strict = false): LoyaltyConfig {
  const bad = (key: string) => new DomainError('CONFIG_INVALIDA', `El ajuste "${key}" es inválido.`);

  let enabled = true;
  const rawEnabled = map.get('loyalty_enabled');
  if (rawEnabled !== undefined) {
    if (rawEnabled === '1') enabled = true;
    else if (rawEnabled === '0') enabled = false;
    else if (strict) throw bad('loyalty_enabled');
  }

  let every = LOYALTY_DEFAULT_EVERY;
  const rawEvery = map.get('loyalty_every');
  if (rawEvery !== undefined) {
    const n = Number(rawEvery);
    if (/^\d+$/.test(rawEvery.trim()) && n >= LOYALTY_EVERY_MIN && n <= LOYALTY_EVERY_MAX) every = n;
    else if (strict) throw bad('loyalty_every');
  }

  let capCents = LOYALTY_DEFAULT_CAP_CENTS;
  const rawCap = map.get('loyalty_reward_cap_cents');
  if (rawCap !== undefined) {
    const n = Number(rawCap);
    if (/^\d+$/.test(rawCap.trim()) && n >= 0 && n <= LOYALTY_CAP_MAX_CENTS) capCents = n;
    else if (strict) throw bad('loyalty_reward_cap_cents');
  }
  return { enabled, every, capCents };
}
