/**
 * Pagos del punto de venta (lógica pura).
 *
 * - Efectivo: aprobado al instante; devuelve el cambio.
 * - Tarjeta: SOLO se reciben los últimos 4 dígitos. Nunca se acepta ni se
 *   almacena un número completo (regla del concurso: sin datos reales de
 *   tarjetas). Los mensajes de error no repiten el valor recibido.
 * - Transferencia: nace 'pendiente' con una referencia; se confirma en caja
 *   comprobando esa referencia (confirmTransfer) y solo entonces pasa a 'aprobado'.
 * - Una venta solo se cierra con estado 'aprobado' (canCloseSale).
 */
import { DomainError } from './errors';

export type PaymentStatus = 'aprobado' | 'rechazado' | 'pendiente';

export const DEFAULT_REJECT_LAST4: readonly string[] = ['0000'];

function assertTotal(totalCents: number): void {
  if (!Number.isSafeInteger(totalCents) || totalCents < 0) {
    throw new DomainError('MONTO_INVALIDO', 'El total debe ser un entero de centavos mayor o igual a 0.');
  }
}

export function payCash(
  totalCents: number,
  receivedCents: number,
): { status: 'aprobado'; changeCents: number } {
  assertTotal(totalCents);
  if (!Number.isSafeInteger(receivedCents) || receivedCents < 0) {
    throw new DomainError('MONTO_INVALIDO', 'El efectivo recibido debe ser un entero de centavos mayor o igual a 0.');
  }
  if (receivedCents < totalCents) {
    throw new DomainError('EFECTIVO_INSUFICIENTE', 'El efectivo recibido es menor al total de la venta.');
  }
  return { status: 'aprobado', changeCents: receivedCents - totalCents };
}

export function payCard(
  totalCents: number,
  last4: string,
  rejectLast4List: readonly string[] = DEFAULT_REJECT_LAST4,
): { status: 'aprobado' | 'rechazado'; reason?: string } {
  assertTotal(totalCents);
  if (typeof last4 !== 'string' || !/^\d{4}$/.test(last4)) {
    throw new DomainError('TARJETA_INVALIDA', 'Ingrese únicamente los últimos 4 dígitos de la tarjeta.');
  }
  if (rejectLast4List.includes(last4)) {
    return { status: 'rechazado', reason: 'Tarjeta rechazada (regla de prueba)' };
  }
  return { status: 'aprobado' };
}

const REFERENCE_RE = /^[A-Za-z0-9-]{4,40}$/;

function normalizeReference(reference: string): string {
  const ref = typeof reference === 'string' ? reference.trim() : '';
  if (!REFERENCE_RE.test(ref)) {
    throw new DomainError(
      'REFERENCIA_INVALIDA',
      'La referencia debe tener entre 4 y 40 caracteres (letras, números o guiones).',
    );
  }
  return ref;
}

export function payTransfer(
  totalCents: number,
  reference: string,
): { status: 'pendiente'; reference: string } {
  assertTotal(totalCents);
  return { status: 'pendiente', reference: normalizeReference(reference) };
}

/** Confirmación hecha en caja al verificar la referencia de la transferencia. */
export function confirmTransfer(reference: string): { status: 'aprobado'; reference: string } {
  return { status: 'aprobado', reference: normalizeReference(reference) };
}

export function canCloseSale(status: PaymentStatus): boolean {
  return status === 'aprobado';
}
