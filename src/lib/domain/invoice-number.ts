/** Número de factura '001-001-000000123': establecimiento(3)-punto(3)-secuencial(9). */
import { DomainError } from './errors';

export type InvoiceNumberParts = { establishment: number; point: number; seq: number };

function assertPositive(value: number, max: number, what: string): void {
  if (!Number.isSafeInteger(value) || value < 1 || value > max) {
    throw new DomainError('FACTURA_INVALIDA', `${what} debe ser un entero entre 1 y ${max}.`);
  }
}

export function formatInvoiceNumber(establishment: number, point: number, seq: number): string {
  assertPositive(establishment, 999, 'El establecimiento');
  assertPositive(point, 999, 'El punto de emisión');
  assertPositive(seq, 999_999_999, 'El secuencial');
  const p = (n: number, w: number) => String(n).padStart(w, '0');
  return `${p(establishment, 3)}-${p(point, 3)}-${p(seq, 9)}`;
}

/** Devuelve null si el texto no tiene el formato exacto o algún componente es 0. */
export function parseInvoiceNumber(text: string): InvoiceNumberParts | null {
  const m = /^(\d{3})-(\d{3})-(\d{9})$/.exec(text);
  if (!m) return null;
  const [establishment, point, seq] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (establishment < 1 || point < 1 || seq < 1) return null;
  return { establishment, point, seq };
}
