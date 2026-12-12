/**
 * Catálogo (productos y categorías) para el panel. Sin borrado duro: un producto con
 * historial de ventas solo se desactiva (sale_items conserva el snapshot de nombre y precio,
 * así que cambiar el precio nunca altera ventas pasadas).
 */
import { and, asc, eq, max, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db/client";
import { categories, products, recipeItems } from "@/lib/db/schema";
import { DomainError } from "@/lib/domain/errors";
import { imageUrlError } from "@/lib/domain/image-url";

type Deps = { db: Db };

export type CatalogCategory = typeof categories.$inferSelect;
export type CatalogProduct = {
  id: string;
  categoryId: string;
  categoryName: string;
  name: string;
  description: string;
  priceCents: number;
  imageUrl: string | null;
  active: boolean;
  sort: number;
  /** false = sin filas en recipe_items: se vende sin descontar insumos ni bloquearse por stock. */
  hasRecipe: boolean;
};

export const CATEGORY_KINDS = ["sabor", "cono", "copa", "topping", "bebida", "otro"] as const;
export const MAX_PRICE_CENTS = 100_000_00; // $100.000: tope de cordura (evita desbordes y typos)

const name = (what: string, max: number) =>
  z
    .string({ error: `${what} es obligatorio.` })
    .transform((s) => s.trim().replace(/\s+/g, " "))
    .pipe(
      z
        .string()
        .min(2, `${what} debe tener al menos 2 caracteres.`)
        .max(max, `${what} admite hasta ${max} caracteres.`),
    );

export const productInputSchema = z.object({
  name: name("El nombre", 80),
  description: z
    .string({ error: "La descripción no es válida." })
    .trim()
    .max(300, "La descripción admite hasta 300 caracteres.")
    .default(""),
  categoryId: z.string({ error: "Elija una categoría." }).min(1, "Elija una categoría.").max(100),
  priceCents: z
    .number({ error: "El precio no es válido." })
    .int("El precio debe estar en centavos enteros.")
    .min(0, "El precio no puede ser negativo.")
    .max(MAX_PRICE_CENTS, "El precio es demasiado alto."),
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
  active: z.boolean({ error: "El estado no es válido." }).default(true),
});
export type ProductInput = z.input<typeof productInputSchema>;

export const categoryInputSchema = z.object({
  name: name("El nombre de la categoría", 40),
  kind: z.enum(CATEGORY_KINDS, { error: "El tipo de categoría no es válido." }).default("otro"),
});

function parse<S extends z.ZodType>(schema: S, raw: unknown, code: string): z.output<S> {
  const r = schema.safeParse(raw);
  if (!r.success) throw new DomainError(code, r.error.issues[0]?.message ?? "Datos inválidos.");
  return r.data;
}

const sameName = (a: string, b: string) => a.localeCompare(b, "es", { sensitivity: "base" }) === 0;

const PRODUCT_COLS = {
  id: products.id,
  categoryId: products.categoryId,
  categoryName: categories.name,
  name: products.name,
  description: products.description,
  priceCents: products.priceCents,
  imageUrl: products.imageUrl,
  active: products.active,
  sort: products.sort,
  hasRecipe: sql<number>`exists (select 1 from ${recipeItems} where ${recipeItems.productId} = ${products.id})`.mapWith(Boolean),
};

/** Todos los productos (activos e inactivos) con su categoría, para el admin. */
export async function listProducts(deps: Deps): Promise<CatalogProduct[]> {
  return deps.db
    .select(PRODUCT_COLS)
    .from(products)
    .innerJoin(categories, eq(categories.id, products.categoryId))
    .orderBy(asc(categories.sort), asc(categories.name), asc(products.sort), asc(products.name));
}

export async function listCategories(deps: Deps): Promise<CatalogCategory[]> {
  return deps.db.select().from(categories).orderBy(asc(categories.sort), asc(categories.name));
}

export async function getProduct(deps: Deps, id: string): Promise<CatalogProduct> {
  const [row] = await deps.db
    .select(PRODUCT_COLS)
    .from(products)
    .innerJoin(categories, eq(categories.id, products.categoryId))
    .where(eq(products.id, id))
    .limit(1);
  if (!row) throw new DomainError("PRODUCTO_NO_ENCONTRADO", "El producto ya no existe.");
  return row;
}

async function assertUniqueProductName(deps: Deps, categoryId: string, nm: string, exceptId?: string) {
  const rows = await deps.db
    .select({ name: products.name })
    .from(products)
    .where(exceptId ? and(eq(products.categoryId, categoryId), ne(products.id, exceptId)) : eq(products.categoryId, categoryId));
  if (rows.some((r) => sameName(r.name, nm))) {
    throw new DomainError("NOMBRE_DUPLICADO", `Ya existe un producto llamado "${nm}" en esa categoría.`);
  }
}

async function assertCategoryExists(deps: Deps, id: string) {
  const [c] = await deps.db.select({ id: categories.id }).from(categories).where(eq(categories.id, id)).limit(1);
  if (!c) throw new DomainError("CATEGORIA_NO_ENCONTRADA", "La categoría elegida no existe.");
}

export async function createProduct(deps: Deps, raw: unknown): Promise<CatalogProduct> {
  const input = parse(productInputSchema, raw, "DATOS_INVALIDOS");
  await assertCategoryExists(deps, input.categoryId);
  await assertUniqueProductName(deps, input.categoryId, input.name);
  const [{ top }] = await deps.db
    .select({ top: max(products.sort) })
    .from(products)
    .where(eq(products.categoryId, input.categoryId));
  const [row] = await deps.db
    .insert(products)
    .values({ ...input, sort: (top ?? 0) + 1 })
    .returning({ id: products.id });
  return getProduct(deps, row.id);
}

export async function updateProduct(deps: Deps, id: string, raw: unknown): Promise<CatalogProduct> {
  const input = parse(productInputSchema, raw, "DATOS_INVALIDOS");
  const current = await getProduct(deps, id);
  if (input.categoryId !== current.categoryId) await assertCategoryExists(deps, input.categoryId);
  await assertUniqueProductName(deps, input.categoryId, input.name, id);
  await deps.db.update(products).set(input).where(eq(products.id, id));
  return getProduct(deps, id);
}

export async function setProductActive(deps: Deps, id: string, active: boolean): Promise<CatalogProduct> {
  if (typeof active !== "boolean") throw new DomainError("DATOS_INVALIDOS", "El estado no es válido.");
  await getProduct(deps, id);
  await deps.db.update(products).set({ active }).where(eq(products.id, id));
  return getProduct(deps, id);
}

export async function createCategory(deps: Deps, raw: unknown): Promise<CatalogCategory> {
  const input = parse(categoryInputSchema, raw, "DATOS_INVALIDOS");
  const all = await listCategories(deps);
  if (all.some((c) => sameName(c.name, input.name))) {
    throw new DomainError("NOMBRE_DUPLICADO", `Ya existe la categoría "${input.name}".`);
  }
  const [row] = await deps.db
    .insert(categories)
    .values({ ...input, sort: Math.max(0, ...all.map((c) => c.sort)) + 1 })
    .returning();
  return row;
}

export async function renameCategory(deps: Deps, id: string, rawName: unknown): Promise<CatalogCategory> {
  const { name: nm } = parse(categoryInputSchema.pick({ name: true }), { name: rawName }, "DATOS_INVALIDOS");
  const all = await listCategories(deps);
  if (!all.some((c) => c.id === id)) throw new DomainError("CATEGORIA_NO_ENCONTRADA", "La categoría ya no existe.");
  if (all.some((c) => c.id !== id && sameName(c.name, nm))) {
    throw new DomainError("NOMBRE_DUPLICADO", `Ya existe la categoría "${nm}".`);
  }
  const [row] = await deps.db.update(categories).set({ name: nm }).where(eq(categories.id, id)).returning();
  return row;
}
