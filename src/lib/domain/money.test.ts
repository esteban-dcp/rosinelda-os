import { describe, expect, it } from 'vitest';
import { DomainError } from './errors';
import { formatCents, mulBps, parseMoneyToCents, percentOf } from './money';

describe('formatCents', () => {
  it.each([
    [0, '$0,00'],
    [5, '$0,05'],
    [99, '$0,99'],
    [100, '$1,00'],
    [1250, '$12,50'],
    [123456, '$1.234,56'],
    [100000000, '$1.000.000,00'],
    [-1250, '-$12,50'],
    [-5, '-$0,05'],
  ])('%i -> %s', (cents, expected) => {
    expect(formatCents(cents)).toBe(expected);
  });

  it('rechaza no enteros', () => {
    expect(() => formatCents(1.5)).toThrow(DomainError);
    expect(() => formatCents(NaN)).toThrow(DomainError);
  });
});

describe('parseMoneyToCents', () => {
  it.each([
    ['12,5', 1250],
    ['12.50', 1250],
    ['12.5', 1250],
    ['$ 3', 300],
    ['$3', 300],
    ['  7  ', 700],
    ['0', 0],
    ['0,05', 5],
    ['0.99', 99],
    ['007', 700],
    ['3,', null],
  ])('%j -> %j', (input, expected) => {
    expect(parseMoneyToCents(input)).toBe(expected);
  });

  it.each(['', '   ', '-3', '-0,50', '1,234', '1.005', 'abc', '12a', '$', '1,2,3', '1 000', '.5', ',50', '3,00,', '1e3', '999999999999'])(
    'rechaza %j',
    (input) => {
      expect(parseMoneyToCents(input)).toBeNull();
    },
  );

  it('aprueba ida y vuelta con formatCents (sin separador de miles)', () => {
    expect(parseMoneyToCents('999999999,99')).toBe(99999999999);
    expect(formatCents(parseMoneyToCents('12,50') as number)).toBe('$12,50');
  });
});

describe('mulBps (half-up)', () => {
  it('15 % de montos en los bordes de 0,5', () => {
    expect(mulBps(0, 1500)).toBe(0);
    expect(mulBps(1, 1500)).toBe(0); // 0,15
    expect(mulBps(3, 1500)).toBe(0); // 0,45
    expect(mulBps(4, 1500)).toBe(1); // 0,60
    expect(mulBps(10, 1500)).toBe(2); // 1,5 -> 2
    expect(mulBps(30, 1500)).toBe(5); // 4,5 -> 5
    expect(mulBps(50, 1500)).toBe(8); // 7,5 -> 8
    expect(mulBps(70, 1500)).toBe(11); // 10,5 -> 11
    expect(mulBps(990, 1500)).toBe(149); // 148,5 -> 149
  });

  it('exacto sin redondeo', () => {
    expect(mulBps(10000, 1500)).toBe(1500);
    expect(mulBps(200, 1200)).toBe(24);
  });

  it('tasa 0 y 100 %', () => {
    expect(mulBps(12345, 0)).toBe(0);
    expect(mulBps(12345, 10000)).toBe(12345);
  });

  it('exactamente .5 sube; justo por debajo baja', () => {
    expect(mulBps(1, 5000)).toBe(1); // 0,5
    expect(mulBps(1, 4999)).toBe(0); // 0,4999
    expect(mulBps(3, 5000)).toBe(2); // 1,5
  });

  it('valores grandes sin error de coma flotante', () => {
    // 9e10 * 1500 = 1,35e14 (seguro). 90000000001 * 1500 = 135000000001500 / 10000 = 13500000000,15
    expect(mulBps(90000000001, 1500)).toBe(13500000000);
    // Justo bajo el .5 con números grandes
    expect(mulBps(100000000001, 4999)).toBe(49990000000); // 49990000000,4999 -> baja
  });

  it('rechaza entradas inválidas', () => {
    expect(() => mulBps(-1, 1500)).toThrow(DomainError);
    expect(() => mulBps(1.5, 1500)).toThrow(DomainError);
    expect(() => mulBps(100, -1)).toThrow(DomainError);
    expect(() => mulBps(100, 15.5)).toThrow(DomainError);
    expect(() => mulBps(Number.MAX_SAFE_INTEGER, 1500)).toThrow(DomainError);
  });
});

describe('percentOf (half-up)', () => {
  it('porcentajes enteros', () => {
    expect(percentOf(1000, 10)).toBe(100);
    expect(percentOf(995, 10)).toBe(100); // 99,5 -> 100
    expect(percentOf(994, 10)).toBe(99); // 99,4
    expect(percentOf(5, 10)).toBe(1); // 0,5 -> 1
    expect(percentOf(4, 10)).toBe(0); // 0,4
    expect(percentOf(333, 100)).toBe(333);
    expect(percentOf(333, 0)).toBe(0);
  });

  it('porcentajes con decimales', () => {
    expect(percentOf(1000, 12.5)).toBe(125);
    expect(percentOf(1, 50)).toBe(1);
    expect(percentOf(10000, 12.35)).toBe(1235); // 12.35*100 en float no es entero exacto
    expect(percentOf(10000, 0.07)).toBe(7);
  });

  it('rechaza porcentajes inválidos', () => {
    expect(() => percentOf(100, -1)).toThrow(DomainError);
    expect(() => percentOf(100, NaN)).toThrow(DomainError);
    expect(() => percentOf(100, Infinity)).toThrow(DomainError);
    expect(() => percentOf(100, 10.005)).toThrow(DomainError);
  });
});
