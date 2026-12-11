import { describe, expect, it } from 'vitest';
import { DomainError } from './errors';
import { formatInvoiceNumber, parseInvoiceNumber } from './invoice-number';

describe('formatInvoiceNumber', () => {
  it('formatea con ceros a la izquierda', () => {
    expect(formatInvoiceNumber(1, 1, 123)).toBe('001-001-000000123');
    expect(formatInvoiceNumber(12, 5, 1)).toBe('012-005-000000001');
    expect(formatInvoiceNumber(999, 999, 999_999_999)).toBe('999-999-999999999');
  });

  it.each([
    [0, 1, 1],
    [1, 0, 1],
    [1, 1, 0],
    [-1, 1, 1],
    [1, 1.5, 1],
    [1000, 1, 1],
    [1, 1000, 1],
    [1, 1, 1_000_000_000],
    [NaN, 1, 1],
  ])('rechaza (%s, %s, %s)', (e, p, s) => {
    expect(() => formatInvoiceNumber(e, p, s)).toThrow(DomainError);
    try {
      formatInvoiceNumber(e, p, s);
    } catch (err) {
      expect((err as DomainError).code).toBe('FACTURA_INVALIDA');
    }
  });
});

describe('parseInvoiceNumber', () => {
  it('parsea un número válido', () => {
    expect(parseInvoiceNumber('001-001-000000123')).toEqual({ establishment: 1, point: 1, seq: 123 });
  });

  it('ida y vuelta', () => {
    const s = formatInvoiceNumber(7, 42, 987654321);
    expect(parseInvoiceNumber(s)).toEqual({ establishment: 7, point: 42, seq: 987654321 });
  });

  it.each(['', '1-1-1', '001-001-12345678', '001-001-0000001234', '001_001_000000123', 'abc-001-000000123', '000-001-000000001', '001-000-000000001', '001-001-000000000', ' 001-001-000000123'])(
    'rechaza %j',
    (s) => {
      expect(parseInvoiceNumber(s)).toBeNull();
    },
  );
});
