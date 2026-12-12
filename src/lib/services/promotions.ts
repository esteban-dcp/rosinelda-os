/**
 * Promociones para el panel. Una promoción vigente afecta los totales del POS (computeTotals
 * la lee de la BD en cada venta) y, si `showOnSite`, aparece en el sitio público.
 * Significado de `value` (igual que el dominio): 'percent' = porcentaje 0,01-100 (hasta 2
 * decimales); 'fixed' = centavos de descuento POR UNIDAD. Vigencia con extremos inclusivos.
 * Borrado duro solo si la promoción nunca se usó en una venta; si no, solo se desactiva.
 */
import { asc, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db/client";
import { categories, products, promotions, saleItems } from "@/lib/db/schema";
import { DomainError } from "@/lib/domain/errors";
import { imageUrlError } from "@/lib/domain/image-url";
import { isPromotionLive } from "@/lib/domain/totals";

type Deps = { db: Db; now?: () => number };

export type PromotionStatus = "vigente" | "programada" | "vencida" | "inactiva";

export type PromotionRow = {
  id: string;
  name: string;
  description: string;
  kind: "percent" | "fixed";
  value: number;
  scope: "product" | "category" | "all";
  productId: string | null;
  categoryId: string | null;
  /** Nombre del producto o categoría de alcance (null si scope = 'all'). */
  scopeName: string | null;
  startsAt: number | null;
  endsAt: number | null;
  active: boolean;
  showOnSite: boolean;
  imageUrl: string | null;
  createdAt: number;
  status: PromotionStatus;
  /** Se usó en alguna venta: no se puede borrar, solo desactivar. */
  used: boolean;
};

/** Tope de cordura para el descuento fijo por unidad ($100.000). */
export const MAX_FIXED_CENTS = 100_000_00;

/** Estado calculado; reutiliza la vigencia del dominio para no divergir de computeTotals. */
export function promotionStatus(
  p: { active: boolean; startsAt: number | null; endsAt: number | null },
  nowMs: number,
): PromotionStatus {
  if (!p.active) return "inactiva";
  if (p.startsAt != null && nowMs < p.startsAt) return "programada";
  if (p.endsAt != null && nowMs > p.endsAt) return "vencida";
  // Coherencia con el dominio (única fuente de la vigencia).
  return isPromotionLive({ ...p, id: "", name: "", kind: "percent", value: 1, scope: "all" }, nowMs)
    ? "vigente"
    : "inactiva";
}

const epoch = z
  .number({ error: "La fecha no es válida." })
  .int("La fecha no es válida.")
  .min(0, "La fecha no es válida.")
  .max(8_640_000_000_000_000, "La fecha no es válida.")
  .nullish()
  .transform((v) => v ?? null);

const optId = z
  .string()
  .max(100)
  .nullish()
  .transform((v) => (v ? v : null));

export const promotionInputSchema = z
  .object({
    name: z
      .string({ error: "El nombre es obligatorio." })
      .transform((s) => s.trim().replace(/\s+/g, " "))
      .pipe(z.string().min(2, "El nombre debe tener al menos 2 caracteres.").max(80, "El nombre admite hasta 80 caracteres.")),
    description: z
      .string({ error: "La descripción no es válida." })
      .trim()
      .max(300, "La descripción admite hasta 300 caracteres.")
      .default(""),
    kind: z.enum(["percent", "fixed"], { error: "Elija el tipo de descuento." }),
    value: z.number({ error: "El valor del descuento no es válido." }).finite("El valor del descuento no es válido."),
    scope: z.enum(["product", "category", "all"], { error: "Elija a qué aplica la promoción." }),
    productId: optId,
    categoryId: optId,
    startsAt: epoch,
    endsAt: epoch,
    active: z.boolean({ error: "El estado no es válido." }).default(true),
    showOnSite: z.boolean({ error: "La visibilidad en el sitio no es válida." }).default(false),
    imageUrl: z
      .string()
      .trim()
      .max(500, "La URL de la imagen es demasiado larga.")
      .superRefine((u, ctx) => {
        const m = imageUrlError(u);
        if (m) ctx.addIssue({ code: "custom", message: m });
      })
      .nullish()
      .transform((u) => (u ? u : null)),
  })
  .superRefine((v, ctx) => {
    const bad = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (v.kind === "percent") {
      if (v.value <= 0 || v.value > 100) bad("value", "El porcentaje debe estar entre 0,01 y 100.");
      else if (Math.abs(v.value * 100 - Math.round(v.value * 100)) > 1e-6) bad("value", "El porcentaje admite como máximo 2 decimales.");
    } else if (v.kind === "fixed") {
      if (!Number.isSafeInteger(v.value) || v.value < 1) bad("value", "El descuento fijo debe ser de al menos 1 centavo (en centavos enteros).");
      else if (v.value > MAX_FIXED_CENTS) bad("value", "El descuento fijo es demasiado alto.");
    }
    if (v.scope === "product" && !v.productId) bad("productId", "Elija el producto de la promoción.");
    if (v.scope === "category" && !v.categoryId) bad("categoryId", "Elija la categoría de la promoción.");
    if (v.startsAt != null && v.endsAt != null && v.startsAt > v.endsAt) {
      bad("endsAt", "La fecha de fin no puede ser anterior a la de inicio.");
    }
  });
export type PromotionInput = z.input<typeof promotionInputSchema>;

function parse(raw: unknown) {
  const r = promotionInputSchema.safeParse(raw);
  if (!r.success) throw new DomainError("DATOS_INVALIDOS", r.error.issues[0]?.message ?? "Datos inválidos.");
  const v = r.data;
  return {
    ...v,
    value: v.kind === "percent" ? Math.round(v.value * 100) / 100 : v.value,
    // Un solo id según el alcance: nunca se guardan ids que el alcance no usa.
    productId: v.scope === "product" ? v.productId : null,
    categoryId: v.scope === "category" ? v.categoryId : null,
  };
}

async function assertTarget(deps: Deps, v: { scope: string; productId: string | null; categoryId: string | null }) {
  if (v.scope === "product") {
    const [p] = await deps.db
      .select({ active: products.active })
      .from(products)
      .where(eq(products.id, v.productId!))
      .limit(1);
    if (!p) throw new DomainError("PRODUCTO_NO_ENCONTRADO", "El producto elegido no existe.");
    if (!p.active) throw new DomainError("PRODUCTO_INACTIVO", "El producto elegido está inactivo.");
  } else if (v.scope === "category") {
    const [c] = await deps.db.select({ id: categories.id }).from(categories).where(eq(categories.id, v.categoryId!)).limit(1);
    if (!c) throw new DomainError("CATEGORIA_NO_ENCONTRADA", "La categoría elegida no existe.");
  }
}

const usedExpr = sql<number>`exists (select 1 from ${saleItems} where ${saleItems.promotionId} = ${promotions.id})`;

function select(db: Db) {
  return db
    .select({
      id: promotions.id,
      name: promotions.name,
      description: promotions.description,
      kind: promotions.kind,
      value: promotions.value,
      scope: promotions.scope,
      productId: promotions.productId,
      categoryId: promotions.categoryId,
      productName: products.name,
      categoryName: categories.name,
      startsAt: promotions.startsAt,
      endsAt: promotions.endsAt,
      active: promotions.active,
      showOnSite: promotions.showOnSite,
      imageUrl: promotions.imageUrl,
      createdAt: promotions.createdAt,
      used: usedExpr,
    })
    .from(promotions)
    .leftJoin(products, eq(products.id, promotions.productId))
    .leftJoin(categories, eq(categories.id, promotions.categoryId));
}

type Raw = Awaited<ReturnType<ReturnType<typeof select>["limit"]>>[number];

function toRow(r: Raw, nowMs: number): PromotionRow {
  const { productName, categoryName, used, ...rest } = r;
  return {
    ...rest,
    scopeName: r.scope === "product" ? productName : r.scope === "category" ? categoryName : null,
    status: promotionStatus(r, nowMs),
    used: Boolean(used),
  };
}

/** Todas las promociones (también inactivas y vencidas), con estado calculado. Más recientes primero. */
export async function listPromotions(deps: Deps): Promise<PromotionRow[]> {
  const now = (deps.now ?? Date.now)();
  const rows = await select(deps.db).orderBy(desc(promotions.createdAt), asc(promotions.name));
  return rows.map((r) => toRow(r, now));
}

export async function getPromotion(deps: Deps, id: string): Promise<PromotionRow> {
  const now = (deps.now ?? Date.now)();
  const [row] = await select(deps.db).where(eq(promotions.id, id)).limit(1);
  if (!row) throw new DomainError("PROMOCION_NO_ENCONTRADA", "La promoción ya no existe.");
  return toRow(row, now);
}

export async function createPromotion(deps: Deps, raw: unknown): Promise<PromotionRow> {
  const v = parse(raw);
  await assertTarget(deps, v);
  const [row] = await deps.db.insert(promotions).values(v).returning({ id: promotions.id });
  return getPromotion(deps, row.id);
}

export async function updatePromotion(deps: Deps, id: string, raw: unknown): Promise<PromotionRow> {
  const v = parse(raw);
  const current = await getPromotion(deps, id);
  // Solo se exige producto activo si cambia el alcance: editar una promo vieja no debe bloquearse.
  if (v.scope !== current.scope || v.productId !== current.productId || v.categoryId !== current.categoryId) {
    await assertTarget(deps, v);
  }
  await deps.db.update(promotions).set(v).where(eq(promotions.id, id));
  return getPromotion(deps, id);
}

export async function setPromotionActive(deps: Deps, id: string, active: boolean): Promise<PromotionRow> {
  if (typeof active !== "boolean") throw new DomainError("DATOS_INVALIDOS", "El estado no es válido.");
  await getPromotion(deps, id);
  await deps.db.update(promotions).set({ active }).where(eq(promotions.id, id));
  return getPromotion(deps, id);
}

/** Borra solo si nunca se usó en una venta (sale_items.promotion_id); si no, hay que desactivarla. */
export async function deletePromotion(deps: Deps, id: string): Promise<{ name: string }> {
  const current = await getPromotion(deps, id);
  if (current.used) {
    throw new DomainError("PROMOCION_USADA", "Esta promoción ya se usó en ventas: no se puede eliminar, solo desactivar.");
  }
  try {
    await deps.db.delete(promotions).where(eq(promotions.id, id));
  } catch {
    // Carrera: se usó en una venta entre la lectura y el borrado (FK).
    throw new DomainError("PROMOCION_USADA", "Esta promoción ya se usó en ventas: no se puede eliminar, solo desactivar.");
  }
  return { name: current.name };
}
