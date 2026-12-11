/**
 * Cálculo de totales de una venta (lógica pura, sin I/O ni fecha implícita).
 *
 * Convenciones:
 * - Dinero en centavos enteros; redondeo half-up con aritmética entera.
 * - Los precios del catálogo son SIN IVA.
 * - Descuentos: por línea, UNA sola promoción vigente aplicable (la de mayor
 *   descuento; en empate, la de menor id lexicográfico).
 *     'percent': value = porcentaje (10 = 10 %), descuento = percentOf(subtotal de línea, value).
 *     'fixed'  : value = centavos de descuento POR UNIDAD; descuento = value * qty.
 *   El descuento de una línea nunca supera su subtotal.
 * - IVA: se aplica UNA sola vez sobre la base imponible de toda la venta
 *     base  = subtotal - descuentos
 *     IVA   = mulBps(base, ivaBps)   (ivaBps 1500 = 15 %, half-up)
 *     total = base + IVA
 *   (no se calcula IVA por línea, para evitar acumular redondeos).
 * - Invariantes: suma(lineSubtotal) = subtotal; subtotal - discount = base; base + tax = total.
 */
import { DomainError } from './errors';
import { mulBps, percentOf } from './money';

export type CartLine = {
  productId: string;
  categoryId: string;
  name: string;
  unitPriceCents: number;
  qty: number;
};

export type Promotion = {
  id: string;
  name: string;
  kind: 'percent' | 'fixed';
  /** percent: porcentaje (0-100, hasta 2 decimales). fixed: centavos por unidad. */
  value: number;
  scope: 'product' | 'category' | 'all';
  productId?: string;
  categoryId?: string;
  /** Epoch ms, inclusivo. null/undefined = sin inicio. */
  startsAt?: number | null;
  /** Epoch ms, inclusivo. null/undefined = sin fin. */
  endsAt?: number | null;
  active: boolean;
};

export type PricedLine = CartLine & {
  lineSubtotalCents: number;
  discountCents: number;
  lineTotalCents: number;
  promotionId: string | null;
};

export type Totals = {
  lines: PricedLine[];
  subtotalCents: number;
  discountCents: number;
  baseCents: number;
  taxCents: number;
  totalCents: number;
};

/** Vigente = activa y nowMs dentro de [startsAt, endsAt] (ambos extremos inclusivos). */
export function isPromotionLive(promo: Promotion, nowMs: number): boolean {
  if (!promo.active) return false;
  if (promo.startsAt != null && nowMs < promo.startsAt) return false;
  if (promo.endsAt != null && nowMs > promo.endsAt) return false;
  return true;
}

function appliesToLine(promo: Promotion, line: CartLine): boolean {
  switch (promo.scope) {
    case 'all':
      return true;
    case 'product':
      return promo.productId !== undefined && promo.productId === line.productId;
    case 'category':
      return promo.categoryId !== undefined && promo.categoryId === line.categoryId;
    default:
      return false;
  }
}

function promoDiscount(promo: Promotion, lineSubtotal: number, qty: number): number {
  let raw: number;
  if (promo.kind === 'percent') {
    if (!Number.isFinite(promo.value) || promo.value < 0 || promo.value > 100) {
      throw new DomainError('PROMOCION_INVALIDA', `La promoción "${promo.name}" tiene un porcentaje inválido.`);
    }
    raw = percentOf(lineSubtotal, promo.value);
  } else if (promo.kind === 'fixed') {
    if (!Number.isSafeInteger(promo.value) || promo.value < 0) {
      throw new DomainError('PROMOCION_INVALIDA', `La promoción "${promo.name}" tiene un descuento fijo inválido.`);
    }
    raw = promo.value * qty;
    if (!Number.isSafeInteger(raw)) {
      throw new DomainError('PROMOCION_INVALIDA', `La promoción "${promo.name}" produce un descuento demasiado grande.`);
    }
  } else {
    throw new DomainError('PROMOCION_INVALIDA', `La promoción "${promo.name}" tiene un tipo desconocido.`);
  }
  return Math.min(raw, lineSubtotal);
}

function safeSum(a: number, b: number): number {
  const s = a + b;
  if (!Number.isSafeInteger(s)) {
    throw new DomainError('MONTO_INVALIDO', 'El total de la venta es demasiado grande para calcular.');
  }
  return s;
}

export function computeTotals(
  lines: readonly CartLine[],
  promotions: readonly Promotion[],
  ivaBps: number,
  nowMs: number,
): Totals {
  if (lines.length === 0) {
    throw new DomainError('CARRITO_VACIO', 'El carrito está vacío.');
  }
  if (!Number.isSafeInteger(ivaBps) || ivaBps < 0) {
    throw new DomainError('IVA_INVALIDO', 'La tasa de IVA debe ser un entero de puntos básicos mayor o igual a 0.');
  }

  const live = promotions.filter((p) => isPromotionLive(p, nowMs));

  let subtotalCents = 0;
  let discountCents = 0;
  const priced: PricedLine[] = lines.map((line) => {
    if (!Number.isSafeInteger(line.qty) || line.qty < 1) {
      throw new DomainError('CANTIDAD_INVALIDA', `La cantidad de "${line.name}" debe ser un entero mayor o igual a 1.`);
    }
    if (!Number.isSafeInteger(line.unitPriceCents) || line.unitPriceCents < 0) {
      throw new DomainError('PRECIO_INVALIDO', `El precio de "${line.name}" debe ser un entero de centavos mayor o igual a 0.`);
    }
    const lineSubtotalCents = line.unitPriceCents * line.qty;
    if (!Number.isSafeInteger(lineSubtotalCents)) {
      throw new DomainError('MONTO_INVALIDO', `El subtotal de "${line.name}" es demasiado grande para calcular.`);
    }

    let best: { id: string; discount: number } | null = null;
    for (const promo of live) {
      if (!appliesToLine(promo, line)) continue;
      const discount = promoDiscount(promo, lineSubtotalCents, line.qty);
      if (discount <= 0) continue;
      if (best === null || discount > best.discount || (discount === best.discount && promo.id < best.id)) {
        best = { id: promo.id, discount };
      }
    }

    const lineDiscount = best?.discount ?? 0;
    subtotalCents = safeSum(subtotalCents, lineSubtotalCents);
    discountCents = safeSum(discountCents, lineDiscount);
    return {
      ...line,
      lineSubtotalCents,
      discountCents: lineDiscount,
      lineTotalCents: lineSubtotalCents - lineDiscount,
      promotionId: best?.id ?? null,
    };
  });

  const baseCents = subtotalCents - discountCents;
  const taxCents = mulBps(baseCents, ivaBps);
  return {
    lines: priced,
    subtotalCents,
    discountCents,
    baseCents,
    taxCents,
    totalCents: safeSum(baseCents, taxCents),
  };
}
