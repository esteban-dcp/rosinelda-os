import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { products, promotions, settings, supplies } from "@/lib/db/schema";
import { getPosCatalog, sellableFromRecipe } from "./pos-catalog";
import { createTestDb, IDS, resetFixtures } from "./test-fixtures";

let db: Db;
let cleanup: () => void;

beforeAll(async () => {
  const t = await createTestDb();
  db = t.db;
  cleanup = t.cleanup;
});
afterAll(() => cleanup());
beforeEach(() => resetFixtures(db, { helado: 120, cono: 10 }));

const NOW = 1_700_000_000_000;
const find = async (id: string) =>
  (await getPosCatalog({ db, now: () => NOW })).categories.flatMap((c) => c.products).find((p) => p.id === id);

describe("sellableFromRecipe", () => {
  it("sin receta es ilimitado y toma el mínimo con receta", () => {
    expect(sellableFromRecipe([])).toBeNull();
    expect(sellableFromRecipe([{ qty: 50, stockQty: 120 }, { qty: 1, stockQty: 10 }])).toBe(2);
    expect(sellableFromRecipe([{ qty: 50, stockQty: 49 }])).toBe(0);
  });
});

describe("getPosCatalog", () => {
  it("devuelve solo productos activos agrupados por categoría con unidades vendibles", async () => {
    const c = await getPosCatalog({ db, now: () => NOW });
    const all = c.categories.flatMap((x) => x.products);
    expect(all.map((p) => p.id).sort()).toEqual([IDS.agua, IDS.cono, IDS.copa].sort());
    expect(all.find((p) => p.id === IDS.viejo)).toBeUndefined();
    expect(await find(IDS.cono)).toMatchObject({ priceCents: 200, categoryId: IDS.catHelados, sellableUnits: 2 }); // 120/50
    expect((await find(IDS.copa))?.sellableUnits).toBe(1); // 120/100
    expect((await find(IDS.agua))?.sellableUnits).toBeNull();
    expect(c.ivaBps).toBe(1500);
    expect(c.rejectLast4).toEqual(["0000"]);
  });

  it("sin stock de un insumo el producto queda en 0 y se omiten categorías vacías", async () => {
    await db.update(supplies).set({ stockQty: 0 }).where(eq(supplies.id, IDS.conoU));
    expect((await find(IDS.cono))?.sellableUnits).toBe(0);
    await db.update(products).set({ active: false }).where(eq(products.categoryId, IDS.catOtros));
    const c = await getPosCatalog({ db, now: () => NOW });
    expect(c.categories.map((x) => x.id)).toEqual([IDS.catHelados]);
  });

  it("incluye promociones activas no vencidas y lee la regla de tarjeta de la config", async () => {
    await db.insert(promotions).values([
      { id: "pr-ok", name: "Todo -10%", kind: "percent", value: 10, scope: "all", endsAt: NOW + 1000 },
      { id: "pr-vencida", name: "Vencida", kind: "percent", value: 10, scope: "all", endsAt: NOW - 1 },
      { id: "pr-off", name: "Off", kind: "percent", value: 10, scope: "all", active: false },
    ]);
    await db.update(settings).set({ value: "0000, 1111" }).where(eq(settings.key, "card_reject_last4"));
    const c = await getPosCatalog({ db, now: () => NOW });
    expect(c.promotions.map((p) => p.id)).toEqual(["pr-ok"]);
    expect(c.rejectLast4).toEqual(["0000", "1111"]);
  });

  it("expone el tope de descuento del cajero (por defecto 10 %) y valida el ajuste", async () => {
    expect((await getPosCatalog({ db })).discountMaxBps).toBe(1000);
    await db.update(settings).set({ value: "2500" }).where(eq(settings.key, "discount_max_bps"));
    expect((await getPosCatalog({ db })).discountMaxBps).toBe(2500);
    await db.delete(settings).where(eq(settings.key, "discount_max_bps"));
    expect((await getPosCatalog({ db })).discountMaxBps).toBe(1000);
    await db.insert(settings).values({ key: "discount_max_bps", value: "20000" });
    await expect(getPosCatalog({ db })).rejects.toMatchObject({ code: "CONFIG_INVALIDA" });
  });

  it("falla si falta el IVA", async () => {
    await db.delete(settings).where(eq(settings.key, "iva_bps"));
    await expect(getPosCatalog({ db })).rejects.toMatchObject({ code: "CONFIG_INVALIDA" });
  });
});
