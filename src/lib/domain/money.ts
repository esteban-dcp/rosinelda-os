/**
 * Utilidades de dinero. Todo el dinero es un entero en centavos.
 * Los redondeos son half-up (0,5 sube) y se calculan solo con enteros:
 * nunca se usa toFixed ni Math.round sobre valores monetarios.
 */
import { DomainError } from './errors';

/** Máximo de dígitos enteros (dólares) aceptados al parsear: evita desbordes. */
const MAX_DOLLAR_DIGITS = 9;

function assertCents(value: number, what: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new DomainError('MONTO_INVALIDO', `${what} debe ser un entero de centavos mayor o igual a 0.`);
  }
}

/** floor(n / d) para enteros n >= 0, d > 0, sin error de coma flotante. */
function divFloor(n: number, d: number): number {
  return (n - (n % d)) / d;
}

/** Formatea centavos como '$12,50' (es-EC): coma decimal, punto de miles, negativos '-$12,50'. */
export function formatCents(cents: number): string {
  if (!Number.isSafeInteger(cents)) {
    throw new DomainError('MONTO_INVALIDO', 'El monto debe ser un entero de centavos.');
  }
  const negative = cents < 0;
  const abs = Math.abs(cents);
  const dollars = divFloor(abs, 100);
  const rest = abs % 100;
  const grouped = String(dollars).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${negative ? '-' : ''}$${grouped},${String(rest).padStart(2, '0')}`;
}

/**
 * Convierte texto a centavos. Acepta '12,5', '12.50', '$ 3', '7'.
 * Devuelve null si está vacío, es negativo, tiene más de 2 decimales o tiene ruido.
 */
export function parseMoneyToCents(input: string): number | null {
  if (typeof input !== 'string') return null;
  const match = /^\$?\s*(\d+)(?:[.,](\d{1,2}))?$/.exec(input.trim());
  if (!match) return null;
  const whole = match[1];
  const frac = (match[2] ?? '').padEnd(2, '0');
  if (whole.replace(/^0+(?=\d)/, '').length > MAX_DOLLAR_DIGITS) return null;
  return Number(whole) * 100 + Number(frac);
}

/** cents * bps / 10000 con redondeo half-up. 1 bps = 0,01 %. cents y bps enteros >= 0. */
export function mulBps(cents: number, bps: number): number {
  assertCents(cents, 'El monto');
  if (!Number.isSafeInteger(bps) || bps < 0) {
    throw new DomainError('BPS_INVALIDO', 'Los puntos básicos deben ser un entero mayor o igual a 0.');
  }
  const scaled = cents * bps + 5000;
  if (!Number.isSafeInteger(scaled)) {
    throw new DomainError('MONTO_INVALIDO', 'El monto es demasiado grande para calcular.');
  }
  return divFloor(scaled, 10000);
}

/**
 * Porcentaje de un monto con half-up. `pct` está en unidades de porcentaje (15 = 15 %)
 * y admite hasta 2 decimales (12,5 = 12,5 %); se convierte a bps antes de operar.
 */
export function percentOf(cents: number, pct: number): number {
  if (!Number.isFinite(pct) || pct < 0) {
    throw new DomainError('PORCENTAJE_INVALIDO', 'El porcentaje debe ser un número mayor o igual a 0.');
  }
  const bps = Math.round(pct * 100);
  if (Math.abs(pct * 100 - bps) > 1e-6) {
    throw new DomainError('PORCENTAJE_INVALIDO', 'El porcentaje admite como máximo 2 decimales.');
  }
  return mulBps(cents, bps);
}
