import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { products, saleItems } from "@/lib/db/schema";
import {
  createCategory,
  createProduct,
  listCategories,
  listProducts,
  renameCategory,
  setProductActive,
  updateProduct,
} from "./catalog";
import { createSale } from "./sales";
import { createTestDb, IDS, resetFixtures } from "./test-fixtures";

let db: Db;
let cleanup: () => void;
beforeAll(async () => {
  const t = await createTestDb();
  db = t.db;
  cleanup = t.cleanup;
});
afterAll(() => cleanup());
beforeEach(() => resetFixtures(db));

const base = { name: "Sundae", description: "Con salsa", categoryId: IDS.catHelados, priceCents: 450, imageUrl: null, active: true };
const code = (p: Promise<unknown>) => p.then(() => "ok", (e) => e.code as string);

describe("productos", () => {
  it("lista activos e inactivos con su categoría", async () => {
    const all = await listProducts({ db });
    expect(all).toHaveLength(4);
    expect(all.find((p) => p.id === IDS.viejo)).toMatchObject({ active: false, categoryName: "Otros" });
  });

  it("crea, edita y desactiva", async () => {
    const p = await createProduct({ db }, { ...base, name: "  Sundae   doble " });
    expect(p).toMatchObject({ name: "Sundae doble", priceCents: 450, categoryName: "Helados", active: true });
    const u = await updateProduct({ db }, p.id, { ...base, name: "Sundae", priceCents: 500, imageUrl: "https://x.public.blob.vercel-storage.com/a.webp", categoryId: IDS.catOtros });
    expect(u).toMatchObject({ name: "Sundae", priceCents: 500, categoryId: IDS.catOtros, imageUrl: "https://x.public.blob.vercel-storage.com/a.webp" });
    expect((await setProductActive({ db }, p.id, false)).active).toBe(false);
    expect((await setProductActive({ db }, p.id, true)).active).toBe(true);
  });

  it("valida precio, nombre, imagen y categoría", async () => {
    expect(await code(createProduct({ db }, { ...base, priceCents: -1 }))).toBe("DATOS_INVALIDOS");
    expect(await code(createProduct({ db }, { ...base, priceCents: 1.5 }))).toBe("DATOS_INVALIDOS");
    expect(await code(createProduct({ db }, { ...base, priceCents: Number.NaN }))).toBe("DATOS_INVALIDOS");
    expect(await code(createProduct({ db }, { ...base, priceCents: Infinity }))).toBe("DATOS_INVALIDOS");
    expect(await code(createProduct({ db }, { ...base, priceCents: "3" }))).toBe("DATOS_INVALIDOS");
    expect(await code(createProduct({ db }, { ...base, priceCents: 10_000_001 }))).toBe("DATOS_INVALIDOS");
    expect(await code(createProduct({ db }, { ...base, name: " " }))).toBe("DATOS_INVALIDOS");
    expect(await code(createProduct({ db }, { ...base, imageUrl: "javascript:alert(1)" }))).toBe("DATOS_INVALIDOS");
    expect(await code(createProduct({ db }, { ...base, categoryId: "nope" }))).toBe("CATEGORIA_NO_ENCONTRADA");
    expect(await code(createProduct({ db }, { ...base, priceCents: 0 }))).toBe("ok"); // gratis es válido
    expect(await listProducts({ db })).toHaveLength(5);
  });

  it("nombre único por categoría (sin distinguir mayúsculas), pero repetible entre categorías", async () => {
    expect(await code(createProduct({ db }, { ...base, name: "cono" }))).toBe("NOMBRE_DUPLICADO");
    expect(await code(createProduct({ db }, { ...base, name: "Cono", categoryId: IDS.catOtros }))).toBe("ok");
    expect(await code(updateProduct({ db }, IDS.copa, { ...base, name: "CONO" }))).toBe("NOMBRE_DUPLICADO");
    expect(await code(updateProduct({ db }, IDS.cono, { ...base, name: "Cono" }))).toBe("ok"); // no choca consigo mismo
    expect(await code(updateProduct({ db }, "no-existe", base))).toBe("PRODUCTO_NO_ENCONTRADO");
  });

  it("cambiar el precio no altera las ventas pasadas y el producto con ventas solo se desactiva", async () => {
    const r = await createSale({ db }, { cashierId: IDS.cashier, lines: [{ productId: IDS.agua, qty: 1 }], payment: { method: "efectivo", receivedCents: 1000 } });
    expect(r.ok).toBe(true);
    await updateProduct({ db }, IDS.agua, { ...base, name: "Agua", categoryId: IDS.catOtros, priceCents: 999 });
    await setProductActive({ db }, IDS.agua, false);
    const [item] = await db.select().from(saleItems);
    expect(item).toMatchObject({ name: "Agua", unitPriceCents: 100 });
    expect((await db.select().from(products).where(eq(products.id, IDS.agua)))[0]).toMatchObject({ priceCents: 999, active: false });
  });
});

describe("categorías", () => {
  it("crea, renombra y valida duplicados", async () => {
    const c = await createCategory({ db }, { name: " Toppings  extra ", kind: "topping" });
    expect(c).toMatchObject({ name: "Toppings extra", kind: "topping" });
    expect(c.sort).toBeGreaterThan(0);
    expect((await renameCategory({ db }, c.id, "Salsas")).name).toBe("Salsas");
    expect(await code(createCategory({ db }, { name: "helados" }))).toBe("NOMBRE_DUPLICADO");
    expect(await code(renameCategory({ db }, c.id, "HELADOS"))).toBe("NOMBRE_DUPLICADO");
    expect(await code(renameCategory({ db }, c.id, "Salsas"))).toBe("ok");
    expect(await code(renameCategory({ db }, "nope", "Algo"))).toBe("CATEGORIA_NO_ENCONTRADA");
    expect(await code(createCategory({ db }, { name: "x" }))).toBe("DATOS_INVALIDOS");
    expect(await code(createCategory({ db }, { name: "Valida", kind: "raro" }))).toBe("DATOS_INVALIDOS");
    expect((await listCategories({ db })).map((x) => x.name)).toEqual(["Helados", "Otros", "Salsas"]);
  });
});

describe("hasRecipe y URL de imagen", () => {
  it("listProducts indica si el producto tiene receta (consulta real a recipe_items)", async () => {
    const all = await listProducts({ db });
    expect(all.some((p) => p.hasRecipe)).toBe(true);
    expect(all.some((p) => !p.hasRecipe)).toBe(true);
    const agua = all.find((p) => p.id === IDS.agua);
    expect(agua?.hasRecipe).toBe(false);
  });

  it("la imagen debe estar en Vercel Blob; vacío/null siguen permitidos", async () => {
    const mk = (imageUrl: string | null) => createProduct({ db }, { ...base, name: `Img ${imageUrl}`, imageUrl });
    expect(await code(mk("https://evil.example/a.png"))).toBe("DATOS_INVALIDOS");
    expect(await code(mk("https://abc.public.blob.vercel-storage.com/products/a.webp"))).toBe("ok");
    expect(await code(mk(""))).toBe("ok");
    expect(await code(mk(null))).toBe("ok");
  });
});
