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
 * - Premio de fidelidad (opcional, ver loyalty.ts): una unidad de UNA línea del pedido, valorada en
 *   min(neto unitario tras promoción, tope). Es un descuento de línea que va DESPUÉS de las promociones
 *   y ANTES del descuento manual.
 * - Descuento manual del pedido (opcional, ver discount.ts): se aplica DESPUÉS de las promociones y del
 *   premio, sobre (subtotal - promociones - premio), y se prorratea entre líneas por mayor resto.
 *   `discountCents` (por línea y de la venta) = promociones + premio + descuento manual, de modo que
 *   suma(line.discountCents) = discountCents y las invariantes de abajo se mantienen.
 * - IVA: se aplica UNA sola vez sobre la base imponible de toda la venta
 *     base  = subtotal - descuentos (promociones + manual)
 *     IVA   = mulBps(base, ivaBps)   (ivaBps 1500 = 15 %, half-up)
 *     total = base + IVA
 *   (no se calcula IVA por línea, para evitar acumular redondeos).
 * - Invariantes: suma(lineSubtotal) = subtotal; subtotal - discount = base; base + tax = total.
 */
import { prorateCents, resolveManualDiscount, type ManualDiscountInput } from './discount';
import { DomainError } from './errors';
import { loyaltyRewardCents } from './loyalty';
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
  /** Descuento total de la línea = promoDiscountCents + loyaltyDiscountCents + manualDiscountCents. */
  discountCents: number;
  promoDiscountCents: number;
  /** Premio de fidelidad aplicado a esta línea (0 si no es la línea canjeada). */
  loyaltyDiscountCents: number;
  /** Parte prorrateada del descuento manual del pedido. */
  manualDiscountCents: number;
  lineTotalCents: number;
  promotionId: string | null;
};

export type Totals = {
  lines: PricedLine[];
  subtotalCents: number;
  /** Descuento total = promociones + premio de fidelidad + descuento manual. */
  discountCents: number;
  promoDiscountCents: number;
  /** Premio de fidelidad (helado gratis); 0 si no hay canje. */
  loyaltyDiscountCents: number;
  /** Producto de la línea canjeada; null si no hay canje. */
  loyaltyProductId: string | null;
  manualDiscountCents: number;
  /** Puntos básicos pedidos si el descuento manual fue en %; null si fue monto fijo o no hay. */
  manualDiscountBps: number | null;
  manualDiscountReason: string | null;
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

/** Canje de fidelidad pedido: la línea (por producto) y el tope del premio en centavos. */
export type LoyaltyRewardInput = { productId: string; capCents: number };

export function computeTotals(
  lines: readonly CartLine[],
  promotions: readonly Promotion[],
  ivaBps: number,
  nowMs: number,
  manual?: ManualDiscountInput | null,
  loyalty?: LoyaltyRewardInput | null,
): Totals {
  if (lines.length === 0) {
    throw new DomainError('CARRITO_VACIO', 'El carrito está vacío.');
  }
  if (!Number.isSafeInteger(ivaBps) || ivaBps < 0) {
    throw new DomainError('IVA_INVALIDO', 'La tasa de IVA debe ser un entero de puntos básicos mayor o igual a 0.');
  }

  const live = promotions.filter((p) => isPromotionLive(p, nowMs));

  let subtotalCents = 0;
  let promoDiscountCents = 0;
  const promoLines: (CartLine & { lineSubtotalCents: number; promoDiscountCents: number; promotionId: string | null })[] = lines.map((line) => {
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
    promoDiscountCents = safeSum(promoDiscountCents, lineDiscount);
    return { ...line, lineSubtotalCents, promoDiscountCents: lineDiscount, promotionId: best?.id ?? null };
  });

  // Premio de fidelidad: una unidad de la línea elegida, tras la promoción y antes del descuento manual.
  let loyaltyDiscountCents = 0;
  let loyaltyProductId: string | null = null;
  const loyaltyShares = promoLines.map(() => 0);
  if (loyalty) {
    const idx = promoLines.findIndex((l) => l.productId === loyalty.productId);
    if (idx < 0) {
      throw new DomainError('PREMIO_LINEA_INVALIDA', 'La línea elegida para el premio de fidelidad no está en el pedido.');
    }
    const l = promoLines[idx];
    loyaltyDiscountCents = loyaltyRewardCents(l.lineSubtotalCents - l.promoDiscountCents, l.qty, loyalty.capCents);
    if (loyaltyDiscountCents < 1) {
      throw new DomainError('PREMIO_SIN_VALOR', 'La línea elegida no tiene valor para regalar (ya es gratis o el tope es $0,00).');
    }
    loyaltyShares[idx] = loyaltyDiscountCents;
    loyaltyProductId = l.productId;
  }

  // Descuento manual: sobre el subtotal tras promociones y premio, prorrateado por el total de cada línea.
  const promotedCents = subtotalCents - promoDiscountCents - loyaltyDiscountCents;
  const resolved = manual ? resolveManualDiscount(manual, promotedCents) : null;
  const manualShares = resolved
    ? prorateCents(resolved.cents, promoLines.map((l, i) => l.lineSubtotalCents - l.promoDiscountCents - loyaltyShares[i]))
    : promoLines.map(() => 0);
  const priced: PricedLine[] = promoLines.map((l, i) => ({
    ...l,
    loyaltyDiscountCents: loyaltyShares[i],
    manualDiscountCents: manualShares[i],
    discountCents: l.promoDiscountCents + loyaltyShares[i] + manualShares[i],
    lineTotalCents: l.lineSubtotalCents - l.promoDiscountCents - loyaltyShares[i] - manualShares[i],
  }));

  const manualDiscountCents = resolved?.cents ?? 0;
  const discountCents = promoDiscountCents + loyaltyDiscountCents + manualDiscountCents;
  const baseCents = subtotalCents - discountCents;
  const taxCents = mulBps(baseCents, ivaBps);
  return {
    lines: priced,
    subtotalCents,
    discountCents,
    promoDiscountCents,
    loyaltyDiscountCents,
    loyaltyProductId,
    manualDiscountCents,
    manualDiscountBps: resolved?.bps ?? null,
    manualDiscountReason: resolved?.reason ?? null,
    baseCents,
    taxCents,
    totalCents: safeSum(baseCents, taxCents),
  };
}
