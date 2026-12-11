/**
 * Consultas de SOLO LECTURA para el sitio público. Reciben `db` para poder probarlas
 * contra una BD temporal; la capa de renderizado/revalidación está en public-site-data.ts.
 */
import { and, asc, desc, eq, gte, isNull, lte, ne, or } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { categories, products, promotions, settings } from "@/lib/db/schema";
import { parseLoyaltyConfig } from "@/lib/domain/loyalty";
import { getIceCreamOfTheDay } from "./dashboard";

/** Solo claves públicas de `settings`: nunca se exponen las internas (IVA, tarjeta, facturación). */
type PublicKey =
  | "business_name"
  | "address"
  | "phone"
  | "email"
  | "instagram"
  | "facebook"
  | "hours"
  | "since";

export interface PublicSettings {
  businessName: string;
  address: string;
  phone: string;
  email: string;
  instagram: string;
  facebook: string;
  hours: string;
  since: string;
  /** Programa de puntos "cada N compras, un helado gratis": solo activado y N (nada del tope ni del contador). */
  loyaltyEnabled: boolean;
  loyaltyEvery: number;
}

export interface PublicProduct {
  id: string;
  name: string;
  description: string;
  priceCents: number;
  imageUrl: string | null;
}

export interface PublicCategory {
  id: string;
  name: string;
  kind: string;
  products: PublicProduct[];
}

export interface PublicPromotion {
  id: string;
  name: string;
  description: string;
  kind: "percent" | "fixed";
  value: number;
  scope: "product" | "category" | "all";
  productName: string | null;
  categoryName: string | null;
  endsAt: number | null;
  imageUrl: string | null;
}

export async function querySettings(db: Db): Promise<PublicSettings> {
  const rows = await db.select().from(settings);
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const get = (k: PublicKey) => (map.get(k) ?? "").trim();
  const loyalty = parseLoyaltyConfig(map);
  return {
    businessName: get("business_name") || "La Rosinelda",
    address: get("address"),
    phone: get("phone"),
    email: get("email"),
    instagram: get("instagram"),
    facebook: get("facebook"),
    hours: get("hours"),
    since: get("since") || "1988",
    loyaltyEnabled: loyalty.enabled,
    loyaltyEvery: loyalty.every,
  };
}

/** Categorías (por `sort`, luego nombre) con sus productos activos (mismo orden); omite las vacías. */
export async function queryMenu(db: Db): Promise<PublicCategory[]> {
  const [cats, prods] = await Promise.all([
    db.select().from(categories).orderBy(asc(categories.sort), asc(categories.name)),
    db
      .select()
      .from(products)
      .where(eq(products.active, true))
      .orderBy(asc(products.sort), asc(products.name)),
  ]);
  const byCat = new Map<string, PublicProduct[]>();
  for (const p of prods) {
    const list = byCat.get(p.categoryId) ?? [];
    list.push({
      id: p.id,
      name: p.name,
      description: p.description,
      priceCents: p.priceCents,
      imageUrl: p.imageUrl,
    });
    byCat.set(p.categoryId, list);
  }
  return cats
    .map((c) => ({ id: c.id, name: c.name, kind: c.kind, products: byCat.get(c.id) ?? [] }))
    .filter((c) => c.products.length > 0);
}

/**
 * Promociones visibles ahora: activas, marcadas "mostrar en el sitio" y vigentes
 * (extremos inclusivos, igual que isPromotionLive). Si apuntan a un producto inactivo, se ocultan.
 */
export async function queryLivePromotions(db: Db, nowMs: number = Date.now()): Promise<PublicPromotion[]> {
  const rows = await db
    .select({
      id: promotions.id,
      name: promotions.name,
      description: promotions.description,
      kind: promotions.kind,
      value: promotions.value,
      scope: promotions.scope,
      endsAt: promotions.endsAt,
      imageUrl: promotions.imageUrl,
      productName: products.name,
      categoryName: categories.name,
    })
    .from(promotions)
    .leftJoin(products, eq(products.id, promotions.productId))
    .leftJoin(categories, eq(categories.id, promotions.categoryId))
    .where(
      and(
        eq(promotions.active, true),
        eq(promotions.showOnSite, true),
        or(isNull(promotions.startsAt), lte(promotions.startsAt, nowMs)),
        or(isNull(promotions.endsAt), gte(promotions.endsAt, nowMs)),
        or(ne(promotions.scope, "product"), eq(products.active, true)),
      ),
    )
    .orderBy(desc(promotions.createdAt), asc(promotions.name));
  return rows;
}

/** Nombre del "helado del día" (sabor activo más vendido de los últimos 7 días) o null si no hay ventas. */
export async function queryIceCreamOfTheDay(db: Db, nowMs: number = Date.now()): Promise<string | null> {
  return (await getIceCreamOfTheDay({ db }, nowMs))?.name ?? null;
}
