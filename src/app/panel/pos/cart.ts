/**
 * Lógica pura del carrito del punto de venta (sin React). Todo lo que se muestra aquí es una
 * VISTA PREVIA: el servidor recalcula con los precios de la BD al cobrar (createSale).
 */
import { parseMoneyToCents } from "@/lib/domain/money";
import { computeTotals, type Promotion, type Totals } from "@/lib/domain/totals";
import type { PosProduct } from "@/lib/services/pos-catalog";

/** Mismo tope por línea que el servidor (MAX_QTY_PER_LINE de sales.ts). */
export const MAX_QTY = 99;

export type CartItem = {
  productId: string;
  categoryId: string;
  name: string;
  unitPriceCents: number;
  qty: number;
  /** Tope por stock (null = sin límite por stock). */
  maxQty: number | null;
};

export type Cart = CartItem[];

/** Máximo vendible de un producto: stock y tope por línea. */
export function maxQtyFor(p: Pick<PosProduct, "sellableUnits">): number {
  return Math.min(MAX_QTY, p.sellableUnits ?? MAX_QTY);
}

export function addToCart(cart: Cart, p: PosProduct): Cart {
  const max = maxQtyFor(p);
  const found = cart.find((i) => i.productId === p.id);
  if (!found) {
    if (max < 1) return cart;
    return [
      ...cart,
      { productId: p.id, categoryId: p.categoryId, name: p.name, unitPriceCents: p.priceCents, qty: 1, maxQty: max },
    ];
  }
  if (found.qty >= max) return cart;
  return cart.map((i) => (i.productId === p.id ? { ...i, qty: i.qty + 1, maxQty: max } : i));
}

/** Fija la cantidad (entero); <= 0 quita la línea; se limita al tope. */
export function setQty(cart: Cart, productId: string, qty: number): Cart {
  if (!Number.isFinite(qty)) return cart;
  const n = Math.trunc(qty);
  if (n < 1) return cart.filter((i) => i.productId !== productId);
  return cart.map((i) => (i.productId === productId ? { ...i, qty: Math.min(n, i.maxQty ?? MAX_QTY, MAX_QTY) } : i));
}

export function changeQty(cart: Cart, productId: string, delta: number): Cart {
  const item = cart.find((i) => i.productId === productId);
  return item ? setQty(cart, productId, item.qty + delta) : cart;
}

/**
 * Firma del contenido a cobrar (líneas y cliente). Mientras no cambie, el POS reutiliza la misma
 * clave de idempotencia; si cambia, se genera otra (es otro cobro).
 */
export function checkoutSignature(cart: Cart, customerId: string | null): string {
  const lines = [...cart].map((i) => `${i.productId}:${i.qty}`).sort();
  return `${customerId ?? "-"}|${lines.join(",")}`;
}

export function removeItem(cart: Cart, productId: string): Cart {
  return cart.filter((i) => i.productId !== productId);
}

/** Tras refrescar el catálogo: actualiza topes, quita productos que ya no existen y recorta cantidades. */
export function syncWithCatalog(cart: Cart, products: readonly PosProduct[]): Cart {
  const byId = new Map(products.map((p) => [p.id, p]));
  const next: Cart = [];
  for (const i of cart) {
    const p = byId.get(i.productId);
    if (!p) continue;
    const max = maxQtyFor(p);
    if (max < 1) continue;
    next.push({ ...i, name: p.name, unitPriceCents: p.priceCents, categoryId: p.categoryId, maxQty: max, qty: Math.min(i.qty, max) });
  }
  return next;
}

export function cartCount(cart: Cart): number {
  return cart.reduce((n, i) => n + i.qty, 0);
}

/** Lo único que se envía al servidor: ids y cantidades. */
export function toCheckoutLines(cart: Cart): { productId: string; qty: number }[] {
  return cart.map((i) => ({ productId: i.productId, qty: i.qty }));
}

/** Vista previa con las mismas reglas del dominio; null si el carrito está vacío o los datos son inválidos. */
export function previewTotals(cart: Cart, promotions: readonly Promotion[], ivaBps: number, nowMs: number): Totals | null {
  if (cart.length === 0) return null;
  try {
    const lines = cart.map(({ productId, categoryId, name, unitPriceCents, qty }) => ({ productId, categoryId, name, unitPriceCents, qty }));
    return computeTotals(lines, promotions, ivaBps, nowMs);
  } catch {
    return null;
  }
}

/** Nombre de la promoción aplicada a cada línea con descuento (para mostrarlo en el carrito). */
export function promotionNames(totals: Totals, promotions: readonly Promotion[]): Map<string, string> {
  const names = new Map(promotions.map((p) => [p.id, p.name]));
  const out = new Map<string, string>();
  for (const l of totals.lines) {
    if (l.promotionId && l.discountCents > 0) out.set(l.productId, names.get(l.promotionId) ?? "Promoción");
  }
  return out;
}

/** Etiqueta de disponibilidad de un producto: null = normal. */
export function stockBadge(p: Pick<PosProduct, "sellableUnits">): { kind: "agotado" | "bajo"; label: string } | null {
  if (p.sellableUnits === null) return null;
  if (p.sellableUnits < 1) return { kind: "agotado", label: "Agotado" };
  if (p.sellableUnits <= 5) return { kind: "bajo", label: `Quedan ${p.sellableUnits}` };
  return null;
}

export function filterProducts(products: readonly PosProduct[], query: string): PosProduct[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...products];
  return products.filter((p) => p.name.toLowerCase().includes(q));
}

/** Efectivo recibido: texto -> centavos (null si no es un monto válido). */
export function parseCash(text: string): number | null {
  return parseMoneyToCents(text);
}

/** Vuelto en vivo; null si falta efectivo o el monto es inválido. */
export function changeFor(totalCents: number, receivedCents: number | null): number | null {
  if (receivedCents === null || receivedCents < totalCents) return null;
  return receivedCents - totalCents;
}

export const QUICK_BILLS_CENTS = [100, 500, 1000, 2000] as const;

export const REFERENCE_RE = /^[A-Za-z0-9-]{4,40}$/;

/** Centavos -> texto editable '12.50' (solo enteros, sin toFixed). */
export function centsToInput(cents: number): string {
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
}
