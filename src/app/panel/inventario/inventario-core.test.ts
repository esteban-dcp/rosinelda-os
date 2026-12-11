import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { recipeItems, stockMovements, supplies } from "@/lib/db/schema";
import type { SessionUser } from "@/lib/auth/session-user";
import { createTestDb, IDS, resetFixtures } from "@/lib/services/test-fixtures";
import { adjustStockCore, createSupplyCore, receiveStockCore, setRecipeCore, updateSupplyCore } from "./inventario-core";

let db: Db;
let cleanup: () => void;
beforeAll(async () => {
  const x = await createTestDb();
  db = x.db;
  cleanup = x.cleanup;
});
afterAll(() => cleanup());
beforeEach(() => resetFixtures(db));

const admin: SessionUser = { id: IDS.admin, email: "admin@test.ec", name: "Admin", role: "admin" };
const cajero: SessionUser = { id: IDS.cashier, email: "caja@test.ec", name: "Cajero", role: "cajero" };
const stock = async () => (await db.select().from(supplies).where(eq(supplies.id, IDS.helado)))[0].stockQty;
const counts = async () => ({
  mv: (await db.select().from(stockMovements)).length,
  sup: (await db.select().from(supplies)).length,
  rec: (await db.select().from(recipeItems)).length,
});

describe("acciones de inventario (núcleo)", () => {
  it("el admin registra ingresos y ajustes; el usuario sale de la sesión", async () => {
    const r = await receiveStockCore({ db }, admin, { supplyId: IDS.helado, qty: 200, userId: IDS.cashier });
    expect(r).toMatchObject({ ok: true, result: { stockQty: 1200 } });
    const a = await adjustStockCore({ db }, admin, { supplyId: IDS.helado, mode: "delta", value: -100, reason: "Merma del día" });
    expect(a).toMatchObject({ ok: true, result: { stockQty: 1100 } });
    const mv = await db.select().from(stockMovements);
    expect(mv.every((m) => m.userId === IDS.admin)).toBe(true);
  });

  it("el cajero recibe 403 en TODAS las acciones y no hay efectos", async () => {
    const before = await counts();
    const results = await Promise.all([
      receiveStockCore({ db }, cajero, { supplyId: IDS.helado, qty: 100 }),
      adjustStockCore({ db }, cajero, { supplyId: IDS.helado, mode: "delta", value: -100, reason: "Intento de cajero" }),
      createSupplyCore({ db }, cajero, { name: "Café", unit: "g" }),
      updateSupplyCore({ db }, cajero, { supplyId: IDS.helado, name: "Hackeado", unit: "g", minQty: 0, costPerUnitMilliCents: 0 }),
      setRecipeCore({ db }, cajero, { productId: IDS.cono, items: [] }),
    ]);
    for (const r of results) expect(r).toMatchObject({ ok: false, status: 403 });
    expect(await stock()).toBe(1000);
    expect(await counts()).toEqual(before);
    expect((await db.select().from(supplies).where(eq(supplies.id, IDS.helado)))[0].name).toBe("Helado base");
  });

  it("sin sesión: 401", async () => {
    expect(await receiveStockCore({ db }, null, { supplyId: IDS.helado, qty: 1 })).toMatchObject({ ok: false, status: 401 });
  });

  it("errores de validación y de negocio con su estado", async () => {
    expect(await receiveStockCore({ db }, admin, { supplyId: IDS.helado, qty: 1.5 })).toMatchObject({ ok: false, status: 400 });
    expect(await adjustStockCore({ db }, admin, { supplyId: IDS.helado, mode: "delta", value: -5000, reason: "Demasiado" })).toMatchObject({ ok: false, status: 409 });
    expect(await receiveStockCore({ db }, admin, { supplyId: "nope", qty: 5 })).toMatchObject({ ok: false, status: 404 });
    expect(await createSupplyCore({ db }, admin, { name: "Helado base", unit: "g" })).toMatchObject({ ok: false, status: 409 });
    expect(await stock()).toBe(1000);
  });

  it("el admin crea, edita insumos y guarda recetas", async () => {
    const c = await createSupplyCore({ db }, admin, { name: "Café", unit: "g", minQty: 100, initialStock: 50 });
    expect(c).toMatchObject({ ok: true, supply: { status: "bajo" } });
    if (!c.ok) return;
    expect(await updateSupplyCore({ db }, admin, { supplyId: c.supply.id, name: "Café molido", unit: "g", minQty: 10, costPerUnitMilliCents: 40 })).toMatchObject({ ok: true, supply: { status: "ok" } });
    expect(await setRecipeCore({ db }, admin, { productId: IDS.agua, items: [{ supplyId: c.supply.id, qty: 7 }] })).toMatchObject({ ok: true });
  });
});
