import { describe, expect, it } from 'vitest';
import { DomainError } from './errors';
import { computeTotals, isPromotionLive, type CartLine, type Promotion } from './totals';

const NOW = 1_800_000_000_000;

function line(over: Partial<CartLine> = {}): CartLine {
  return { productId: 'p1', categoryId: 'c1', name: 'Helado', unitPriceCents: 100, qty: 1, ...over };
}
function promo(over: Partial<Promotion> = {}): Promotion {
  return { id: 'promo-a', name: 'Promo', kind: 'percent', value: 10, scope: 'all', active: true, ...over };
}
function code(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    return e instanceof DomainError ? e.code : `OTRO:${String(e)}`;
  }
  return undefined;
}

describe('isPromotionLive', () => {
  it('activa sin fechas', () => {
    expect(isPromotionLive(promo(), NOW)).toBe(true);
    expect(isPromotionLive(promo({ startsAt: null, endsAt: null }), NOW)).toBe(true);
  });
  it('inactiva nunca vigente', () => {
    expect(isPromotionLive(promo({ active: false }), NOW)).toBe(false);
  });
  it('futura (aún no inicia)', () => {
    expect(isPromotionLive(promo({ startsAt: NOW + 1 }), NOW)).toBe(false);
  });
  it('vencida', () => {
    expect(isPromotionLive(promo({ endsAt: NOW - 1 }), NOW)).toBe(false);
  });
  it('extremos inclusivos', () => {
    expect(isPromotionLive(promo({ startsAt: NOW }), NOW)).toBe(true);
    expect(isPromotionLive(promo({ endsAt: NOW }), NOW)).toBe(true);
    expect(isPromotionLive(promo({ startsAt: NOW - 10, endsAt: NOW + 10 }), NOW)).toBe(true);
  });
});

describe('computeTotals: sin promociones', () => {
  it('una línea con IVA 15 %', () => {
    const t = computeTotals([line({ unitPriceCents: 250, qty: 2 })], [], 1500, NOW);
    expect(t).toMatchObject({ subtotalCents: 500, discountCents: 0, baseCents: 500, taxCents: 75, totalCents: 575 });
    expect(t.lines[0]).toMatchObject({ lineSubtotalCents: 500, discountCents: 0, lineTotalCents: 500, promotionId: null });
  });

  it('conserva los campos de la línea', () => {
    const t = computeTotals([line({ name: 'Cono', productId: 'x' })], [], 1500, NOW);
    expect(t.lines[0]).toMatchObject({ name: 'Cono', productId: 'x', categoryId: 'c1', unitPriceCents: 100, qty: 1 });
  });

  it('redondeo half-up del IVA en el borde .5', () => {
    // 10 * 15 % = 1,5 -> 2
    expect(computeTotals([line({ unitPriceCents: 10 })], [], 1500, NOW).taxCents).toBe(2);
    // 30 * 15 % = 4,5 -> 5
    expect(computeTotals([line({ unitPriceCents: 30 })], [], 1500, NOW).taxCents).toBe(5);
    // 3 * 15 % = 0,45 -> 0
    expect(computeTotals([line({ unitPriceCents: 3 })], [], 1500, NOW).taxCents).toBe(0);
  });

  it('IVA se aplica una sola vez sobre la base total (no por línea)', () => {
    // Tres líneas de 10: por línea sería 3 * 2 = 6; sobre la base 30 -> 4,5 -> 5.
    const t = computeTotals([line({ unitPriceCents: 10 }), line({ productId: 'p2', unitPriceCents: 10 }), line({ productId: 'p3', unitPriceCents: 10 })], [], 1500, NOW);
    expect(t.baseCents).toBe(30);
    expect(t.taxCents).toBe(5);
    expect(t.totalCents).toBe(35);
  });

  it('tasa 0 %', () => {
    const t = computeTotals([line({ unitPriceCents: 199, qty: 3 })], [], 0, NOW);
    expect(t.taxCents).toBe(0);
    expect(t.totalCents).toBe(597);
  });

  it('tasa 12 % (1200 bps)', () => {
    const t = computeTotals([line({ unitPriceCents: 1000, qty: 1 })], [], 1200, NOW);
    expect(t.taxCents).toBe(120);
    expect(t.totalCents).toBe(1120);
    // 4,5 -> 5 con 12 %: base 375 * 0,12 = 45
    expect(computeTotals([line({ unitPriceCents: 375 })], [], 1200, NOW).taxCents).toBe(45);
    // base 1 * 12 % = 0,12 -> 0; base 4 -> 0,48 -> 0; base 5 -> 0,6 -> 1
    expect(computeTotals([line({ unitPriceCents: 4 })], [], 1200, NOW).taxCents).toBe(0);
    expect(computeTotals([line({ unitPriceCents: 5 })], [], 1200, NOW).taxCents).toBe(1);
  });

  it('precio 0 permitido', () => {
    const t = computeTotals([line({ unitPriceCents: 0 })], [promo()], 1500, NOW);
    expect(t.totalCents).toBe(0);
    expect(t.lines[0].promotionId).toBeNull();
  });

  it('cantidades altas', () => {
    const t = computeTotals([line({ unitPriceCents: 199, qty: 10_000 })], [], 1500, NOW);
    expect(t.subtotalCents).toBe(1_990_000);
    expect(t.taxCents).toBe(298_500);
    expect(t.totalCents).toBe(2_288_500);
  });

  it('no muta las entradas', () => {
    const lines = [line()];
    const promos = [promo()];
    const l = JSON.stringify(lines);
    const p = JSON.stringify(promos);
    computeTotals(lines, promos, 1500, NOW);
    expect(JSON.stringify(lines)).toBe(l);
    expect(JSON.stringify(promos)).toBe(p);
  });
});

describe('computeTotals: descuentos', () => {
  it('porcentaje con IVA sobre la base descontada', () => {
    // 2 x 500 = 1000, 10 % = 100, base 900, IVA 135, total 1035
    const t = computeTotals([line({ unitPriceCents: 500, qty: 2 })], [promo()], 1500, NOW);
    expect(t).toMatchObject({ subtotalCents: 1000, discountCents: 100, baseCents: 900, taxCents: 135, totalCents: 1035 });
    expect(t.lines[0]).toMatchObject({ discountCents: 100, lineTotalCents: 900, promotionId: 'promo-a' });
  });

  it('porcentaje redondea half-up por línea', () => {
    // 995 * 10 % = 99,5 -> 100
    expect(computeTotals([line({ unitPriceCents: 995 })], [promo()], 0, NOW).discountCents).toBe(100);
    // 994 -> 99,4 -> 99
    expect(computeTotals([line({ unitPriceCents: 994 })], [promo()], 0, NOW).discountCents).toBe(99);
  });

  it('varias líneas con fracciones: el redondeo es por línea y se suma', () => {
    // 33 * 15 % = 4,95 -> 5 ; 17 * 15 % = 2,55 -> 3 ; 5 * 15 % = 0,75 -> 1  => 9
    const t = computeTotals(
      [line({ productId: 'a', unitPriceCents: 33 }), line({ productId: 'b', unitPriceCents: 17 }), line({ productId: 'c', unitPriceCents: 5 })],
      [promo({ value: 15 })],
      1500,
      NOW,
    );
    expect(t.lines.map((l) => l.discountCents)).toEqual([5, 3, 1]);
    expect(t.subtotalCents).toBe(55);
    expect(t.discountCents).toBe(9);
    expect(t.baseCents).toBe(46);
    expect(t.taxCents).toBe(7); // 6,9 -> 7
    expect(t.totalCents).toBe(53);
  });

  it('fijo = valor por unidad x cantidad', () => {
    const t = computeTotals([line({ unitPriceCents: 300, qty: 3 })], [promo({ kind: 'fixed', value: 50 })], 1500, NOW);
    expect(t.discountCents).toBe(150);
    expect(t.baseCents).toBe(750);
    expect(t.taxCents).toBe(113); // 112,5 -> 113
    expect(t.totalCents).toBe(863);
  });

  it('fijo mayor que el precio: nunca supera el subtotal de la línea', () => {
    const t = computeTotals([line({ unitPriceCents: 100, qty: 2 })], [promo({ kind: 'fixed', value: 500 })], 1500, NOW);
    expect(t.lines[0]).toMatchObject({ discountCents: 200, lineTotalCents: 0 });
    expect(t.baseCents).toBe(0);
    expect(t.taxCents).toBe(0);
    expect(t.totalCents).toBe(0);
  });

  it('100 % deja la línea en 0', () => {
    const t = computeTotals([line({ unitPriceCents: 333 })], [promo({ value: 100 })], 1500, NOW);
    expect(t.lines[0].lineTotalCents).toBe(0);
    expect(t.totalCents).toBe(0);
  });

  it('promoción de descuento 0 no se registra como aplicada', () => {
    const t = computeTotals([line({ unitPriceCents: 3 })], [promo({ value: 10 })], 0, NOW); // 0,3 -> 0
    expect(t.lines[0].promotionId).toBeNull();
    const t2 = computeTotals([line()], [promo({ kind: 'fixed', value: 0 })], 0, NOW);
    expect(t2.lines[0].promotionId).toBeNull();
  });

  it('el descuento de una línea no se transfiere a otras', () => {
    const t = computeTotals(
      [line({ unitPriceCents: 100 }), line({ productId: 'p2', unitPriceCents: 100 })],
      [promo({ kind: 'fixed', value: 500, scope: 'product', productId: 'p1' })],
      0,
      NOW,
    );
    expect(t.lines.map((l) => l.discountCents)).toEqual([100, 0]);
    expect(t.totalCents).toBe(100);
  });
});

describe('computeTotals: vigencia y escopes', () => {
  const cases: [string, Partial<Promotion>][] = [
    ['inactiva', { active: false }],
    ['vencida', { endsAt: NOW - 1 }],
    ['futura', { startsAt: NOW + 1 }],
  ];
  it.each(cases)('promoción %s no se aplica', (_n, over) => {
    const t = computeTotals([line({ unitPriceCents: 1000 })], [promo(over)], 0, NOW);
    expect(t.discountCents).toBe(0);
    expect(t.lines[0].promotionId).toBeNull();
  });

  it('la hora entra como parámetro: misma promo, distinto instante', () => {
    const p = promo({ startsAt: NOW, endsAt: NOW + 1000 });
    expect(computeTotals([line({ unitPriceCents: 1000 })], [p], 0, NOW - 1).discountCents).toBe(0);
    expect(computeTotals([line({ unitPriceCents: 1000 })], [p], 0, NOW + 500).discountCents).toBe(100);
    expect(computeTotals([line({ unitPriceCents: 1000 })], [p], 0, NOW + 1001).discountCents).toBe(0);
  });

  it('scope product', () => {
    const p = promo({ scope: 'product', productId: 'p2' });
    const t = computeTotals([line({ productId: 'p1', unitPriceCents: 1000 }), line({ productId: 'p2', unitPriceCents: 1000 })], [p], 0, NOW);
    expect(t.lines.map((l) => l.discountCents)).toEqual([0, 100]);
  });

  it('scope category', () => {
    const p = promo({ scope: 'category', categoryId: 'c2' });
    const t = computeTotals(
      [line({ productId: 'p1', categoryId: 'c1', unitPriceCents: 1000 }), line({ productId: 'p2', categoryId: 'c2', unitPriceCents: 1000 })],
      [p],
      0,
      NOW,
    );
    expect(t.lines.map((l) => l.promotionId)).toEqual([null, 'promo-a']);
  });

  it('scope all', () => {
    const t = computeTotals([line({ unitPriceCents: 1000 }), line({ productId: 'p2', categoryId: 'c9', unitPriceCents: 1000 })], [promo()], 0, NOW);
    expect(t.lines.map((l) => l.discountCents)).toEqual([100, 100]);
  });

  it('scope product/category sin id objetivo no aplica a nada', () => {
    const t = computeTotals(
      [line({ unitPriceCents: 1000 })],
      [promo({ id: 'a', scope: 'product' }), promo({ id: 'b', scope: 'category' })],
      0,
      NOW,
    );
    expect(t.discountCents).toBe(0);
  });
});

describe('computeTotals: elección de promoción', () => {
  it('elige la de mayor descuento, no se acumulan', () => {
    const t = computeTotals(
      [line({ unitPriceCents: 1000 })],
      [promo({ id: 'a', value: 10 }), promo({ id: 'b', value: 25 }), promo({ id: 'c', kind: 'fixed', value: 200 })],
      0,
      NOW,
    );
    expect(t.lines[0]).toMatchObject({ discountCents: 250, promotionId: 'b' });
  });

  it('compara en centavos, no por tipo: fijo puede ganar a porcentaje', () => {
    const t = computeTotals(
      [line({ unitPriceCents: 1000, qty: 2 })],
      [promo({ id: 'pct', value: 10 }), promo({ id: 'fix', kind: 'fixed', value: 150 })],
      0,
      NOW,
    );
    expect(t.lines[0]).toMatchObject({ discountCents: 300, promotionId: 'fix' });
  });

  it('empate: gana el menor id lexicográfico, sin importar el orden de entrada', () => {
    const a = promo({ id: 'a', value: 10 });
    const b = promo({ id: 'b', kind: 'fixed', value: 100 }); // mismo descuento: 100
    const c = promo({ id: 'c', value: 10 });
    for (const order of [[a, b, c], [c, b, a], [b, c, a], [b, a, c]]) {
      expect(computeTotals([line({ unitPriceCents: 1000 })], order, 0, NOW).lines[0].promotionId).toBe('a');
    }
  });

  it('empate por tope (ambas igualan el subtotal): menor id', () => {
    const t = computeTotals(
      [line({ unitPriceCents: 100 })],
      [promo({ id: 'z', value: 100 }), promo({ id: 'm', kind: 'fixed', value: 9999 })],
      0,
      NOW,
    );
    expect(t.lines[0]).toMatchObject({ discountCents: 100, promotionId: 'm' });
  });

  it('cada línea elige su propia promoción', () => {
    const t = computeTotals(
      [line({ productId: 'p1', categoryId: 'c1', unitPriceCents: 1000 }), line({ productId: 'p2', categoryId: 'c2', unitPriceCents: 1000 })],
      [
        promo({ id: 'all', value: 5 }),
        promo({ id: 'cat2', scope: 'category', categoryId: 'c2', value: 20 }),
        promo({ id: 'prod1', scope: 'product', productId: 'p1', value: 8 }),
      ],
      0,
      NOW,
    );
    expect(t.lines.map((l) => l.promotionId)).toEqual(['prod1', 'cat2']);
    expect(t.discountCents).toBe(80 + 200);
  });

  it('ignora promos no vigentes aunque darían más descuento', () => {
    const t = computeTotals(
      [line({ unitPriceCents: 1000 })],
      [promo({ id: 'good', value: 5 }), promo({ id: 'old', value: 90, endsAt: NOW - 1 })],
      0,
      NOW,
    );
    expect(t.lines[0].promotionId).toBe('good');
  });
});

describe('computeTotals: errores', () => {
  it('carrito vacío', () => {
    expect(code(() => computeTotals([], [], 1500, NOW))).toBe('CARRITO_VACIO');
  });
  it.each([0, -1, 1.5, NaN, Infinity])('cantidad inválida %s', (qty) => {
    expect(code(() => computeTotals([line({ qty })], [], 1500, NOW))).toBe('CANTIDAD_INVALIDA');
  });
  it.each([-1, 10.5, NaN, Infinity])('precio inválido %s', (unitPriceCents) => {
    expect(code(() => computeTotals([line({ unitPriceCents })], [], 1500, NOW))).toBe('PRECIO_INVALIDO');
  });
  it('subtotal desbordado', () => {
    expect(code(() => computeTotals([line({ unitPriceCents: 2 ** 40, qty: 2 ** 20 })], [], 1500, NOW))).toBe('MONTO_INVALIDO');
  });
  it('IVA inválido', () => {
    expect(code(() => computeTotals([line()], [], -1, NOW))).toBe('IVA_INVALIDO');
    expect(code(() => computeTotals([line()], [], 15.5, NOW))).toBe('IVA_INVALIDO');
  });
  it('promoción vigente aplicable con valores inválidos', () => {
    expect(code(() => computeTotals([line()], [promo({ value: 101 })], 0, NOW))).toBe('PROMOCION_INVALIDA');
    expect(code(() => computeTotals([line()], [promo({ value: -5 })], 0, NOW))).toBe('PROMOCION_INVALIDA');
    expect(code(() => computeTotals([line()], [promo({ kind: 'fixed', value: 1.5 })], 0, NOW))).toBe('PROMOCION_INVALIDA');
    expect(code(() => computeTotals([line()], [promo({ kind: 'fixed', value: -1 })], 0, NOW))).toBe('PROMOCION_INVALIDA');
  });
  it('una promoción inválida pero no vigente no rompe la venta', () => {
    expect(code(() => computeTotals([line()], [promo({ value: 500, active: false })], 0, NOW))).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Prueba de propiedades con PRNG de semilla fija (mulberry32), sin librerías.
// ---------------------------------------------------------------------------
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Half-up de n*d/10000 con BigInt: oráculo independiente de la implementación. */
function oracleBps(cents: number, bps: number): number {
  return Number((BigInt(cents) * BigInt(bps) + BigInt(5000)) / BigInt(10000));
}

describe('computeTotals: propiedades (500 carritos, semilla fija)', () => {
  const rnd = mulberry32(20260611);
  const int = (min: number, max: number) => min + Math.floor(rnd() * (max - min + 1));
  const pick = <T,>(xs: readonly T[]): T => xs[int(0, xs.length - 1)];

  it('se cumplen los invariantes y coincide con un oráculo BigInt', () => {
    const rates = [0, 1200, 1500, 500, 1];
    for (let i = 0; i < 500; i++) {
      const lines: CartLine[] = Array.from({ length: int(1, 8) }, (_, k) => ({
        productId: `p${int(1, 6)}`,
        categoryId: `c${int(1, 3)}`,
        name: `Item ${k}`,
        unitPriceCents: pick([0, 1, 5, 33, 99, 125, 199, 250, int(0, 5000)]),
        qty: pick([1, 1, 2, 3, 7, int(1, 200)]),
      }));
      const promos: Promotion[] = Array.from({ length: int(0, 5) }, (_, k) => {
        const scope = pick(['product', 'category', 'all'] as const);
        return {
          id: `pr${k}`,
          name: `Promo ${k}`,
          kind: pick(['percent', 'fixed'] as const),
          value: 0,
          scope,
          productId: scope === 'product' ? `p${int(1, 6)}` : undefined,
          categoryId: scope === 'category' ? `c${int(1, 3)}` : undefined,
          startsAt: pick([null, undefined, NOW - 1000, NOW + 1000]),
          endsAt: pick([null, undefined, NOW + 1000, NOW - 1000]),
          active: rnd() < 0.85,
        };
      }).map((p) => ({ ...p, value: p.kind === 'percent' ? int(0, 100) : int(0, 800) }));
      const iva = pick(rates);

      const t = computeTotals(lines, promos, iva, NOW);

      // Invariantes
      expect(t.lines.reduce((s, l) => s + l.lineSubtotalCents, 0)).toBe(t.subtotalCents);
      expect(t.lines.reduce((s, l) => s + l.discountCents, 0)).toBe(t.discountCents);
      expect(t.subtotalCents - t.discountCents).toBe(t.baseCents);
      expect(t.baseCents + t.taxCents).toBe(t.totalCents);
      expect(t.taxCents).toBe(oracleBps(t.baseCents, iva));
      for (const l of t.lines) {
        expect(Number.isInteger(l.discountCents)).toBe(true);
        expect(l.discountCents).toBeGreaterThanOrEqual(0);
        expect(l.discountCents).toBeLessThanOrEqual(l.lineSubtotalCents);
        expect(l.lineTotalCents).toBe(l.lineSubtotalCents - l.discountCents);
        expect(l.lineSubtotalCents).toBe(l.unitPriceCents * l.qty);
        expect(l.promotionId === null).toBe(l.discountCents === 0);
      }
      expect(Number.isInteger(t.totalCents)).toBe(true);

      // Oráculo independiente del descuento por línea (mayor descuento; empate menor id)
      t.lines.forEach((l, idx) => {
        let best = 0;
        let bestId: string | null = null;
        for (const p of promos) {
          if (!p.active) continue;
          if (p.startsAt != null && NOW < p.startsAt) continue;
          if (p.endsAt != null && NOW > p.endsAt) continue;
          if (p.scope === 'product' && p.productId !== lines[idx].productId) continue;
          if (p.scope === 'category' && p.categoryId !== lines[idx].categoryId) continue;
          const raw = p.kind === 'percent' ? oracleBps(l.lineSubtotalCents, p.value * 100) : p.value * l.qty;
          const d = Math.min(raw, l.lineSubtotalCents);
          if (d > 0 && (d > best || (d === best && bestId !== null && p.id < bestId))) {
            best = d;
            bestId = p.id;
          }
        }
        expect(l.discountCents).toBe(best);
        expect(l.promotionId).toBe(bestId);
      });
    }
  });
});
