import { describe, expect, it } from 'vitest';
import {
  assertWithinCashierCap,
  formatBps,
  normalizeDiscountReason,
  prorateCents,
  resolveManualDiscount,
} from './discount';
import { DomainError } from './errors';
import { computeTotals, type CartLine, type Promotion } from './totals';

const NOW = 1_800_000_000_000;
const line = (over: Partial<CartLine> = {}): CartLine => ({ productId: 'p1', categoryId: 'c1', name: 'Helado', unitPriceCents: 100, qty: 1, ...over });
const code = (fn: () => unknown): string | undefined => {
  try {
    fn();
  } catch (e) {
    return e instanceof DomainError ? e.code : `OTRO:${String(e)}`;
  }
  return undefined;
};
const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
const pct = (bps: number, reason = 'Cliente frecuente') => ({ kind: 'percent' as const, bps, reason });
const amt = (cents: number, reason = 'Cortesía') => ({ kind: 'amount' as const, cents, reason });

describe('motivo', () => {
  it('es obligatorio: 3 a 120 caracteres tras recortar', () => {
    expect(normalizeDiscountReason('  abc ')).toBe('abc');
    expect(normalizeDiscountReason('x'.repeat(120))).toHaveLength(120);
    expect(code(() => normalizeDiscountReason('ab'))).toBe('DESCUENTO_MOTIVO_REQUERIDO');
    expect(code(() => normalizeDiscountReason('   '))).toBe('DESCUENTO_MOTIVO_REQUERIDO');
    expect(code(() => normalizeDiscountReason('x'.repeat(121)))).toBe('DESCUENTO_MOTIVO_REQUERIDO');
    expect(code(() => normalizeDiscountReason(undefined))).toBe('DESCUENTO_MOTIVO_REQUERIDO');
  });
});

describe('resolveManualDiscount', () => {
  it('porcentaje half-up sobre la base promocionada', () => {
    // 1005 * 10 % = 100,5 -> 101
    expect(resolveManualDiscount(pct(1000), 1005)).toEqual({ cents: 101, bps: 1000, reason: 'Cliente frecuente' });
    // 1004 * 10 % = 100,4 -> 100
    expect(resolveManualDiscount(pct(1000), 1004).cents).toBe(100);
    // 12,5 % de 800 = 100 exacto
    expect(resolveManualDiscount(pct(1250), 800).cents).toBe(100);
    // 100 % = toda la base
    expect(resolveManualDiscount(pct(10000), 777).cents).toBe(777);
  });

  it('monto fijo: sin bps, y nunca más que la base', () => {
    expect(resolveManualDiscount(amt(250), 1000)).toEqual({ cents: 250, bps: null, reason: 'Cortesía' });
    expect(resolveManualDiscount(amt(1000), 1000).cents).toBe(1000);
    expect(code(() => resolveManualDiscount(amt(1001), 1000))).toBe('DESCUENTO_EXCEDE_BASE');
  });

  it('rechaza valores inválidos y descuentos de $0', () => {
    expect(code(() => resolveManualDiscount(pct(0), 1000))).toBe('DESCUENTO_INVALIDO');
    expect(code(() => resolveManualDiscount(pct(10001), 1000))).toBe('DESCUENTO_INVALIDO');
    expect(code(() => resolveManualDiscount(pct(12.5), 1000))).toBe('DESCUENTO_INVALIDO');
    expect(code(() => resolveManualDiscount(pct(-5), 1000))).toBe('DESCUENTO_INVALIDO');
    expect(code(() => resolveManualDiscount(amt(0), 1000))).toBe('DESCUENTO_INVALIDO');
    expect(code(() => resolveManualDiscount(amt(-1), 1000))).toBe('DESCUENTO_INVALIDO');
    expect(code(() => resolveManualDiscount(amt(1.5), 1000))).toBe('DESCUENTO_INVALIDO');
    // 0,01 % de $1,00 = 0,01 centavos -> 0: nada que descontar
    expect(code(() => resolveManualDiscount(pct(1), 100))).toBe('DESCUENTO_INVALIDO');
    expect(code(() => resolveManualDiscount({ kind: 'otro', reason: 'abc' } as never, 100))).toBe('DESCUENTO_INVALIDO');
    expect(code(() => resolveManualDiscount(pct(1000, 'ab'), 1000))).toBe('DESCUENTO_MOTIVO_REQUERIDO');
  });
});

describe('prorateCents (mayor resto)', () => {
  it('reparte con restos: 100 entre 333/333/334', () => {
    // exactos 33,3 / 33,3 / 33,4 -> piso 33/33/33, sobra 1 -> al mayor resto (la tercera)
    expect(prorateCents(100, [333, 333, 334])).toEqual([33, 33, 34]);
  });

  it('empate de restos: gana el menor índice', () => {
    expect(prorateCents(100, [100, 100, 100])).toEqual([34, 33, 33]);
    expect(prorateCents(2, [1, 1, 1])).toEqual([1, 1, 0]);
  });

  it('líneas de peso 0 no reciben nada; monto 0 y monto = base', () => {
    expect(prorateCents(5, [0, 10, 0])).toEqual([0, 5, 0]);
    expect(prorateCents(0, [10, 20])).toEqual([0, 0]);
    expect(prorateCents(30, [10, 20])).toEqual([10, 20]);
    expect(code(() => prorateCents(31, [10, 20]))).toBe('DESCUENTO_EXCEDE_BASE');
  });

  it('montos grandes (sin perder exactitud por encima de 2^53)', () => {
    // 3e9 * 4/9 = 1 333 333 333,33 ; 3e9 * 5/9 = 1 666 666 666,67 -> sobra 1 al segundo
    expect(prorateCents(3_000_000_000, [4_000_000_000, 5_000_000_000])).toEqual([1_333_333_333, 1_666_666_667]);
  });

  it('propiedad: suma exacta, ninguna cuota pasa de su peso y difiere < 1 del exacto', () => {
    let seed = 12345;
    const rnd = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    for (let k = 0; k < 300; k++) {
      const weights = Array.from({ length: 1 + rnd(7) }, () => rnd(5000));
      const total = sum(weights);
      if (total === 0) continue;
      const amount = rnd(total + 1);
      const out = prorateCents(amount, weights);
      expect(sum(out)).toBe(amount);
      out.forEach((v, i) => {
        expect(v).toBeLessThanOrEqual(weights[i]);
        expect(Math.abs(v - (amount * weights[i]) / total)).toBeLessThan(1);
      });
    }
  });
});

describe('tope del cajero', () => {
  it('en %: compara bps', () => {
    expect(code(() => assertWithinCashierCap(pct(1000), 1000, 1000))).toBeUndefined();
    expect(code(() => assertWithinCashierCap(pct(1001), 1000, 1000))).toBe('DESCUENTO_EXCEDE_TOPE');
    expect(code(() => assertWithinCashierCap(pct(1), 1000, 0))).toBe('DESCUENTO_EXCEDE_TOPE');
  });

  it('en monto: equivalente exacto sobre la base promocionada (con enteros)', () => {
    expect(code(() => assertWithinCashierCap(amt(100), 1000, 1000))).toBeUndefined(); // 10 % exacto
    expect(code(() => assertWithinCashierCap(amt(101), 1000, 1000))).toBe('DESCUENTO_EXCEDE_TOPE');
    expect(code(() => assertWithinCashierCap(amt(1000), 1000, 10000))).toBeUndefined();
  });

  it('tope inválido en la configuración', () => {
    expect(code(() => assertWithinCashierCap(pct(100), 1000, -1))).toBe('CONFIG_INVALIDA');
    expect(code(() => assertWithinCashierCap(pct(100), 1000, 10001))).toBe('CONFIG_INVALIDA');
  });
});

describe('formatBps', () => {
  it('formatea en %', () => {
    expect(formatBps(1000)).toBe('10 %');
    expect(formatBps(1250)).toBe('12,5 %');
    expect(formatBps(1)).toBe('0,01 %');
    expect(formatBps(10000)).toBe('100 %');
  });
});

describe('computeTotals con descuento manual', () => {
  const promoCono: Promotion = { id: 'pr', name: 'Cono -10 %', kind: 'percent', value: 10, scope: 'product', productId: 'cono', active: true };
  const cono = line({ productId: 'cono', name: 'Cono', unitPriceCents: 200, qty: 2 });
  const copa = line({ productId: 'copa', name: 'Copa', unitPriceCents: 350, qty: 1 });

  it('sin descuento manual los campos manuales son 0/null y nada cambia', () => {
    const t = computeTotals([cono], [], 1500, NOW);
    expect(t).toMatchObject({ discountCents: 0, promoDiscountCents: 0, manualDiscountCents: 0, manualDiscountBps: null, manualDiscountReason: null });
    expect(computeTotals([cono], [], 1500, NOW, null)).toEqual(t);
  });

  it('% sobre el subtotal ya promocionado: promo + manual, IVA único sobre la base final', () => {
    // subtotal 750; promo cono: 10 % de 400 = 40 -> promocionado 710; manual 10 % = 71
    // descuento 111, base 639, IVA 15 % = 95,85 -> 96, total 735
    const t = computeTotals([cono, copa], [promoCono], 1500, NOW, pct(1000));
    expect(t).toMatchObject({
      subtotalCents: 750,
      promoDiscountCents: 40,
      manualDiscountCents: 71,
      manualDiscountBps: 1000,
      manualDiscountReason: 'Cliente frecuente',
      discountCents: 111,
      baseCents: 639,
      taxCents: 96,
      totalCents: 735,
    });
    // prorrateo por el total de cada línea tras promociones (360 y 350): 36 y 35 exactos
    expect(t.lines[0]).toMatchObject({ promoDiscountCents: 40, manualDiscountCents: 36, discountCents: 76, lineTotalCents: 324, promotionId: 'pr' });
    expect(t.lines[1]).toMatchObject({ promoDiscountCents: 0, manualDiscountCents: 35, discountCents: 35, lineTotalCents: 315, promotionId: null });
  });

  it('monto fijo; las líneas cuadran con la venta', () => {
    const t = computeTotals([cono, copa], [promoCono], 1500, NOW, amt(100));
    expect(t).toMatchObject({ manualDiscountCents: 100, manualDiscountBps: null, discountCents: 140, baseCents: 610, taxCents: 92, totalCents: 702 });
    // 610 * 15 % = 91,5 -> 92 (half-up)
    expect(sum(t.lines.map((l) => l.discountCents))).toBe(t.discountCents);
    expect(sum(t.lines.map((l) => l.manualDiscountCents))).toBe(100);
    expect(sum(t.lines.map((l) => l.lineTotalCents))).toBe(t.baseCents);
    // 100 * 360/710 = 50,70 ; 100 * 350/710 = 49,30 -> piso 50 + 49 = 99, sobra 1 al mayor resto (la primera)
    expect(t.lines.map((l) => l.manualDiscountCents)).toEqual([51, 49]);
  });

  it('IVA half-up sobre la base final, no sobre cada línea', () => {
    // 110 - 100 = base 10; IVA 15 % = 1,5 -> 2; total 12
    const t = computeTotals([line({ unitPriceCents: 110 })], [], 1500, NOW, amt(100));
    expect(t).toMatchObject({ baseCents: 10, taxCents: 2, totalCents: 12 });
    // tres líneas de 33 con 10 % manual
    const t3 = computeTotals([line({ productId: 'a', unitPriceCents: 33 }), line({ productId: 'b', unitPriceCents: 33 }), line({ productId: 'c', unitPriceCents: 33 })], [], 1500, NOW, pct(1000));
    // subtotal 99, manual 9,9 -> 10, base 89, IVA 13,35 -> 13, total 102; prorrateo 10 entre 33/33/33 -> 4/3/3
    expect(t3).toMatchObject({ subtotalCents: 99, manualDiscountCents: 10, baseCents: 89, taxCents: 13, totalCents: 102 });
    expect(t3.lines.map((l) => l.manualDiscountCents)).toEqual([4, 3, 3]);
  });

  it('descuento 100 %: total $0,00 (base e IVA en 0); líneas en 0', () => {
    const t = computeTotals([cono, copa], [promoCono], 1500, NOW, pct(10000, 'Cortesía de la casa'));
    expect(t).toMatchObject({ subtotalCents: 750, discountCents: 750, baseCents: 0, taxCents: 0, totalCents: 0, manualDiscountCents: 710 });
    expect(t.lines.every((l) => l.lineTotalCents === 0)).toBe(true);
  });

  it('con promociones que dejan la base en 0, un descuento manual no tiene de dónde salir', () => {
    const todo: Promotion = { id: 'p100', name: 'Gratis', kind: 'percent', value: 100, scope: 'all', active: true };
    expect(code(() => computeTotals([cono], [todo], 1500, NOW, pct(1000)))).toBe('DESCUENTO_INVALIDO');
    expect(code(() => computeTotals([cono], [todo], 1500, NOW, amt(1)))).toBe('DESCUENTO_EXCEDE_BASE');
  });

  it('errores de descuento no tocan las reglas existentes', () => {
    expect(code(() => computeTotals([cono], [], 1500, NOW, amt(401)))).toBe('DESCUENTO_EXCEDE_BASE');
    expect(code(() => computeTotals([cono], [], 1500, NOW, pct(1000, 'x')))).toBe('DESCUENTO_MOTIVO_REQUERIDO');
    expect(code(() => computeTotals([], [], 1500, NOW, pct(1000)))).toBe('CARRITO_VACIO');
  });

  it('invariantes en un barrido: suma de líneas, base = subtotal - descuentos, total = base + IVA', () => {
    for (const bps of [1, 7, 333, 999, 1000, 2500, 3333, 9999, 10000]) {
      const lines = [line({ productId: 'a', unitPriceCents: 199, qty: 3 }), line({ productId: 'b', unitPriceCents: 101, qty: 2 }), line({ productId: 'c', unitPriceCents: 7, qty: 5 })];
      let t;
      try {
        t = computeTotals(lines, [], 1500, NOW, pct(bps));
      } catch (e) {
        expect((e as DomainError).code).toBe('DESCUENTO_INVALIDO'); // 0,01 % de ese subtotal = 0
        continue;
      }
      expect(sum(t.lines.map((l) => l.discountCents))).toBe(t.discountCents);
      expect(sum(t.lines.map((l) => l.lineTotalCents))).toBe(t.baseCents);
      expect(t.subtotalCents - t.discountCents).toBe(t.baseCents);
      expect(t.baseCents + t.taxCents).toBe(t.totalCents);
      t.lines.forEach((l) => expect(l.lineTotalCents).toBeGreaterThanOrEqual(0));
    }
  });
});
