/**
 * Catálogo del punto de venta (solo lectura): productos activos por categoría con las
 * unidades vendibles según el stock, promociones para la vista previa y la configuración
 * necesaria en caja. Es solo una vista previa: createSale recalcula todo con datos de la BD.
 */
import { asc, eq, inArray } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { categories, products, promotions, recipeItems, settings, supplies } from "@/lib/db/schema";
import { DomainError } from "@/lib/domain/errors";
import { DEFAULT_DISCOUNT_MAX_BPS } from "@/lib/domain/discount";
import { parseLoyaltyConfig, type LoyaltyConfig } from "@/lib/domain/loyalty";
import { DEFAULT_REJECT_LAST4 } from "@/lib/domain/payments";
import type { Promotion } from "@/lib/domain/totals";

type Deps = { db: Db; now?: () => number };

export type PosProduct = {
  id: string;
  name: string;
  /** Descripción del catálogo (el armador de helados la usa para reconocer copas-base). */
  description: string;
  priceCents: number;
  imageUrl: string | null;
  categoryId: string;
  /** Unidades que se pueden vender con el stock actual; null = sin receta (ilimitado). */
  sellableUnits: number | null;
};

export type PosCategory = {
  id: string;
  name: string;
  kind: string;
  products: PosProduct[];
};

export type PosCatalog = {
  categories: PosCategory[];
  /** Activas y no vencidas (la vigencia exacta la decide computeTotals con la hora). */
  promotions: Promotion[];
  ivaBps: number;
  /** Tope de descuento manual del cajero en bps (`discount_max_bps`, por defecto 1000 = 10 %). */
  discountMaxBps: number;
  /** Últimos 4 dígitos de tarjeta que la regla de prueba rechaza. */
  rejectLast4: string[];
  /** Programa de puntos: activado, compras por premio y tope del premio (la vista previa; el servidor decide). */
  loyalty: LoyaltyConfig;
};

/** min sobre la receta de floor(stock / qty); sin receta = null (ilimitado). */
export function sellableFromRecipe(recipe: { qty: number; stockQty: number }[]): number | null {
  if (recipe.length === 0) return null;
  return Math.min(...recipe.map((r) => Math.max(0, Math.floor(r.stockQty / r.qty))));
}

export async function getPosCatalog(deps: Deps): Promise<PosCatalog> {
  const { db } = deps;
  const nowMs = (deps.now ?? Date.now)();

  const [cats, prods, recipeRows, promoRows, cfgRows] = await Promise.all([
    db.select().from(categories).orderBy(asc(categories.sort), asc(categories.name)),
    db
      .select()
      .from(products)
      .where(eq(products.active, true))
      .orderBy(asc(products.sort), asc(products.name)),
    db
      .select({ productId: recipeItems.productId, qty: recipeItems.qty, stockQty: supplies.stockQty })
      .from(recipeItems)
      .innerJoin(supplies, eq(supplies.id, recipeItems.supplyId)),
    db.select().from(promotions).where(eq(promotions.active, true)),
    db
      .select()
      .from(settings)
      .where(inArray(settings.key, ["iva_bps", "card_reject_last4", "discount_max_bps", "loyalty_enabled", "loyalty_every", "loyalty_reward_cap_cents"])),
  ]);

  const cfg = new Map(cfgRows.map((r) => [r.key, r.value]));
  const ivaBps = Number(cfg.get("iva_bps"));
  if (!Number.isSafeInteger(ivaBps) || ivaBps < 0) {
    throw new DomainError("CONFIG_INVALIDA", 'Falta o es inválido el ajuste "iva_bps".');
  }
  const discountMaxBps = cfg.has("discount_max_bps") ? Number(cfg.get("discount_max_bps")) : DEFAULT_DISCOUNT_MAX_BPS;
  if (!Number.isSafeInteger(discountMaxBps) || discountMaxBps < 0 || discountMaxBps > 10000) {
    throw new DomainError("CONFIG_INVALIDA", 'El ajuste "discount_max_bps" es inválido.');
  }
  const rejectLast4 = cfg.has("card_reject_last4")
    ? cfg
        .get("card_reject_last4")!
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : [...DEFAULT_REJECT_LAST4];

  const recipeByProduct = new Map<string, { qty: number; stockQty: number }[]>();
  for (const r of recipeRows) {
    const list = recipeByProduct.get(r.productId) ?? [];
    list.push({ qty: r.qty, stockQty: r.stockQty });
    recipeByProduct.set(r.productId, list);
  }

  const byCategory = new Map<string, PosProduct[]>();
  for (const p of prods) {
    const list = byCategory.get(p.categoryId) ?? [];
    list.push({
      id: p.id,
      name: p.name,
      description: p.description,
      priceCents: p.priceCents,
      imageUrl: p.imageUrl,
      categoryId: p.categoryId,
      sellableUnits: sellableFromRecipe(recipeByProduct.get(p.id) ?? []),
    });
    byCategory.set(p.categoryId, list);
  }

  return {
    categories: cats
      .map((c) => ({ id: c.id, name: c.name, kind: c.kind, products: byCategory.get(c.id) ?? [] }))
      .filter((c) => c.products.length > 0),
    promotions: promoRows
      .filter((p) => p.endsAt == null || p.endsAt >= nowMs)
      .map((p) => ({
        id: p.id,
        name: p.name,
        kind: p.kind,
        value: p.value,
        scope: p.scope,
        productId: p.productId ?? undefined,
        categoryId: p.categoryId ?? undefined,
        startsAt: p.startsAt,
        endsAt: p.endsAt,
        active: p.active,
      })),
    ivaBps,
    discountMaxBps,
    rejectLast4,
    loyalty: parseLoyaltyConfig(cfg),
  };
}
