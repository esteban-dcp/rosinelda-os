/** Programa de puntos (dominio puro): contador derivado, valor del premio y totales con premio al centavo. */
import { describe, expect, it } from 'vitest';
import { DomainError } from './errors';
import {
  isConsumidorFinal,
  isLoyaltyEligibleKind,
  loyaltyProgress,
  loyaltyRewardCents,
  parseLoyaltyConfig,
} from './loyalty';
import { computeTotals, type CartLine, type Promotion } from './totals';

const NOW = 1_800_000_000_000;
const line = (over: Partial<CartLine> = {}): CartLine => ({ productId: 'p1', categoryId: 'c1', name: 'Cono', unitPriceCents: 200, qty: 1, ...over });
const promo = (over: Partial<Promotion> = {}): Promotion => ({ id: 'pr', name: 'Promo', kind: 'percent', value: 10, scope: 'product', productId: 'p1', active: true, ...over });
const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e instanceof DomainError ? e.code : `OTRO:${String(e)}`;
  }
  return undefined;
};
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe('loyaltyProgress (contador derivado)', () => {
  it.each([
    // compras, canjes activos, N, ganados, disponibles, faltan, ciclo
    [0, 0, 10, 0, 0, 10, 0],
    [9, 0, 10, 0, 0, 1, 9],
    [10, 0, 10, 1, 1, 10, 0],
    [11, 0, 10, 1, 1, 9, 1],
    [19, 0, 10, 1, 1, 1, 9],
    [20, 0, 10, 2, 2, 10, 0],
    [11, 1, 10, 1, 0, 9, 1],
    [20, 1, 10, 2, 1, 10, 0],
    [9, 1, 10, 0, 0, 1, 9], // anulación de una compra previa: disponibles acotados a 0, sin negativos
    [5, 0, 5, 1, 1, 5, 0], // N configurable
    [4, 3, 2, 2, 0, 2, 0],
  ])('compras %i, canjes %i, N %i', (purchases, red, every, earned, available, toNext, cycle) => {
    expect(loyaltyProgress(purchases, red, every)).toEqual({ purchases, every, earned, redeemed: red, available, toNext, cycle });
  });

  it('rechaza N fuera de 2..50 y contadores inválidos', () => {
    for (const n of [0, 1, 51, 1.5, NaN]) expect(code(() => loyaltyProgress(5, 0, n))).toBe('CONFIG_INVALIDA');
    expect(code(() => loyaltyProgress(-1, 0, 10))).toBe('MONTO_INVALIDO');
    expect(code(() => loyaltyProgress(1, -1, 10))).toBe('MONTO_INVALIDO');
  });
});

describe('loyaltyRewardCents', () => {
  it('mínimo entre neto unitario y tope; el neto unitario baja al entero', () => {
    expect(loyaltyRewardCents(200, 1, 450)).toBe(200);
    expect(loyaltyRewardCents(600, 1, 450)).toBe(450);
    expect(loyaltyRewardCents(600, 3, 450)).toBe(200);
    expect(loyaltyRewardCents(1000, 3, 450)).toBe(333); // 333,33 -> 333: nunca regala más de lo que vale una unidad
    expect(loyaltyRewardCents(200, 1, 0)).toBe(0);
    expect(loyaltyRewardCents(0, 2, 450)).toBe(0);
  });
  it('valida entradas', () => {
    expect(code(() => loyaltyRewardCents(-1, 1, 450))).toBe('MONTO_INVALIDO');
    expect(code(() => loyaltyRewardCents(100, 0, 450))).toBe('MONTO_INVALIDO');
    expect(code(() => loyaltyRewardCents(100, 1, -1))).toBe('CONFIG_INVALIDA');
  });
});

describe('elegibilidad y cliente', () => {
  it('solo copa, cono y sabor', () => {
    for (const k of ['copa', 'cono', 'sabor']) expect(isLoyaltyEligibleKind(k)).toBe(true);
    for (const k of ['topping', 'bebida', 'otro', '', null, undefined]) expect(isLoyaltyEligibleKind(k)).toBe(false);
  });
  it('Consumidor final es RUC 9999999999999', () => {
    expect(isConsumidorFinal({ docType: 'ruc', docNumber: '9999999999999' })).toBe(true);
    expect(isConsumidorFinal({ docType: 'cedula', docNumber: '9999999999999' })).toBe(false);
    expect(isConsumidorFinal({ docType: 'ruc', docNumber: '1000000002001' })).toBe(false);
  });
});

describe('parseLoyaltyConfig', () => {
  const cfg = (o: Record<string, string | undefined>, strict = false) => parseLoyaltyConfig(new Map(Object.entries(o).filter((e): e is [string, string] => e[1] !== undefined)), strict);
  it('ausente = defecto (activado, 10, $4,50)', () => {
    expect(cfg({})).toEqual({ enabled: true, every: 10, capCents: 450 });
  });
  it('lee los tres ajustes', () => {
    expect(cfg({ loyalty_enabled: '0', loyalty_every: '7', loyalty_reward_cap_cents: '0' })).toEqual({ enabled: false, every: 7, capCents: 0 });
  });
  it('inválido: defecto al mostrar, CONFIG_INVALIDA al vender (estricto)', () => {
    for (const bad of [{ loyalty_enabled: 'si' }, { loyalty_every: '1' }, { loyalty_every: '51' }, { loyalty_every: 'x' }, { loyalty_reward_cap_cents: '-5' }, { loyalty_reward_cap_cents: '4.5' }]) {
      expect(cfg(bad)).toEqual({ enabled: true, every: 10, capCents: 450 });
      expect(code(() => cfg(bad, true))).toBe('CONFIG_INVALIDA');
    }
  });
});

describe('computeTotals con premio de fidelidad', () => {
  it('sin premio (null o ausente) no cambia nada', () => {
    const lines = [line({ unitPriceCents: 250, qty: 2 }), line({ productId: 'p2', unitPriceCents: 99 })];
    const base = computeTotals(lines, [promo()], 1500, NOW, { kind: 'percent', bps: 1000, reason: 'Frecuente' });
    const withNull = computeTotals(lines, [promo()], 1500, NOW, { kind: 'percent', bps: 1000, reason: 'Frecuente' }, null);
    expect(withNull).toEqual(base);
    expect(base.loyaltyDiscountCents).toBe(0);
    expect(base.loyaltyProductId).toBeNull();
  });

  it('una unidad de la línea, valor = neto unitario cuando es menor al tope', () => {
    // cono 200 + agua 100 = 300; premio 200; base 100; IVA 15; total 115
    const t = computeTotals([line(), line({ productId: 'p2', name: 'Agua', unitPriceCents: 100 })], [], 1500, NOW, null, { productId: 'p1', capCents: 450 });
    expect(t).toMatchObject({ subtotalCents: 300, loyaltyDiscountCents: 200, loyaltyProductId: 'p1', discountCents: 200, baseCents: 100, taxCents: 15, totalCents: 115 });
    expect(t.lines[0]).toMatchObject({ loyaltyDiscountCents: 200, discountCents: 200, lineTotalCents: 0 });
    expect(t.lines[1]).toMatchObject({ loyaltyDiscountCents: 0, discountCents: 0, lineTotalCents: 100 });
  });

  it('tope: producto de $6,00 con tope $4,50 regala $4,50; IVA half-up sobre la base final', () => {
    // 600 - 450 = 150; IVA 22,5 -> 23; total 173
    const t = computeTotals([line({ unitPriceCents: 600 })], [], 1500, NOW, null, { productId: 'p1', capCents: 450 });
    expect(t).toMatchObject({ loyaltyDiscountCents: 450, baseCents: 150, taxCents: 23, totalCents: 173 });
  });

  it('cantidad > 1: solo una unidad gratis', () => {
    // 3 x 200 = 600; premio 200; base 400; IVA 60; total 460
    const t = computeTotals([line({ qty: 3 })], [], 1500, NOW, null, { productId: 'p1', capCents: 450 });
    expect(t).toMatchObject({ subtotalCents: 600, loyaltyDiscountCents: 200, baseCents: 400, taxCents: 60, totalCents: 460 });
    expect(t.lines[0].lineTotalCents).toBe(400);
  });

  it('promoción primero: el neto unitario sale de la línea ya promocionada', () => {
    // 3 x 200 = 600, promo 10 % = 60 -> neto 540 -> unitario 180; premio 180; base 360; IVA 54; total 414
    const t = computeTotals([line({ qty: 3 })], [promo()], 1500, NOW, null, { productId: 'p1', capCents: 450 });
    expect(t).toMatchObject({ promoDiscountCents: 60, loyaltyDiscountCents: 180, discountCents: 240, baseCents: 360, taxCents: 54, totalCents: 414 });
  });

  it('premio + promoción + descuento manual: orden, prorrateo y suma exacta al centavo', () => {
    // cono x2 = 400 (promo 10 % = 40, neto 360, unitario 180) + copa 350 = 750
    // premio 180 (sobre cono); manual 10 % sobre 750-40-180 = 530 -> 53; pesos cono 180 / copa 350 -> 18 y 35
    // descuento total 40+180+53 = 273; base 477; IVA 71,55 -> 72; total 549
    const lines = [line({ qty: 2 }), line({ productId: 'p2', name: 'Copa', unitPriceCents: 350 })];
    const t = computeTotals(lines, [promo()], 1500, NOW, { kind: 'percent', bps: 1000, reason: 'Frecuente' }, { productId: 'p1', capCents: 450 });
    expect(t).toMatchObject({
      subtotalCents: 750,
      promoDiscountCents: 40,
      loyaltyDiscountCents: 180,
      manualDiscountCents: 53,
      discountCents: 273,
      baseCents: 477,
      taxCents: 72,
      totalCents: 549,
    });
    expect(t.lines.map((l) => [l.promoDiscountCents, l.loyaltyDiscountCents, l.manualDiscountCents, l.discountCents, l.lineTotalCents])).toEqual([
      [40, 180, 18, 238, 162],
      [0, 0, 35, 35, 315],
    ]);
    expect(sum(t.lines.map((l) => l.discountCents))).toBe(t.discountCents);
    expect(sum(t.lines.map((l) => l.lineTotalCents))).toBe(t.baseCents);
  });

  it('el monto manual se compara con lo que queda tras el premio', () => {
    // 300 - 200 = 100 restante: un monto de 101 se rechaza, 100 pasa
    const lines = [line(), line({ productId: 'p2', unitPriceCents: 100 })];
    const loy = { productId: 'p1', capCents: 450 };
    expect(code(() => computeTotals(lines, [], 1500, NOW, { kind: 'amount', cents: 101, reason: 'Cortesía' }, loy))).toBe('DESCUENTO_EXCEDE_BASE');
    const t = computeTotals(lines, [], 1500, NOW, { kind: 'amount', cents: 100, reason: 'Cortesía' }, loy);
    expect(t).toMatchObject({ discountCents: 300, baseCents: 0, taxCents: 0, totalCents: 0 });
  });

  it('errores: línea fuera del pedido, sin valor (gratis por promoción o tope 0)', () => {
    expect(code(() => computeTotals([line()], [], 1500, NOW, null, { productId: 'zzz', capCents: 450 }))).toBe('PREMIO_LINEA_INVALIDA');
    expect(code(() => computeTotals([line()], [promo({ value: 100 })], 1500, NOW, null, { productId: 'p1', capCents: 450 }))).toBe('PREMIO_SIN_VALOR');
    expect(code(() => computeTotals([line()], [], 1500, NOW, null, { productId: 'p1', capCents: 0 }))).toBe('PREMIO_SIN_VALOR');
  });

  it('premio que cubre todo el pedido: total $0,00', () => {
    const t = computeTotals([line()], [], 1500, NOW, null, { productId: 'p1', capCents: 450 });
    expect(t).toMatchObject({ discountCents: 200, baseCents: 0, taxCents: 0, totalCents: 0 });
  });
});
