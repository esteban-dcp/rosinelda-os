import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { recipeItems, stockMovements, supplies } from "@/lib/db/schema";
import { DomainError } from "@/lib/domain/errors";
import {
  adjustStock,
  createSupply,
  getLowStockSupplies,
  getRecipe,
  listMovements,
  listProductsWithRecipeStatus,
  listSupplies,
  receiveStock,
  setRecipe,
  supplyStatus,
  updateSupply,
} from "./inventory";
import { createSale, voidInvoice } from "./sales";
import { createTestDb, IDS, resetFixtures } from "./test-fixtures";

let db: Db;
let cleanup: () => void;
beforeAll(async () => {
  const x = await createTestDb();
  db = x.db;
  cleanup = x.cleanup;
});
afterAll(() => cleanup());
beforeEach(() => resetFixtures(db));

const deps = () => ({ db });
const stock = async (id: string) => (await db.select().from(supplies).where(eq(supplies.id, id)))[0].stockQty;
const code = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    if (e instanceof DomainError) return e.code;
    throw e;
  }
  return "OK";
};

/** stock_qty de cada insumo == suma de sus movimientos (solo insumos con movimientos). */
async function expectLedgerConsistent() {
  const rows = await db
    .select({ id: supplies.id, stock: supplies.stockQty, sum: sql<number>`coalesce(sum(${stockMovements.qty}), 0)` })
    .from(supplies)
    .leftJoin(stockMovements, eq(stockMovements.supplyId, supplies.id))
    .groupBy(supplies.id);
  for (const r of rows) expect(r.stock).toBe(Number(r.sum) + (r.id === IDS.helado ? 1000 : r.id === IDS.conoU ? 10 : 0));
}

const sell = (productId: string, n = 1) =>
  createSale(deps(), { cashierId: IDS.cashier, lines: [{ productId, qty: n }], payment: { method: "efectivo", receivedCents: 100_000 } });

describe("insumos", () => {
  it("supplyStatus: ok / bajo / agotado", () => {
    expect(supplyStatus(0, 0)).toBe("agotado");
    expect(supplyStatus(5, 10)).toBe("bajo");
    expect(supplyStatus(10, 10)).toBe("bajo");
    expect(supplyStatus(11, 10)).toBe("ok");
    expect(supplyStatus(3, 0)).toBe("ok");
  });

  it("listSupplies y getLowStockSupplies con estado", async () => {
    await db.update(supplies).set({ minQty: 2000 }).where(eq(supplies.id, IDS.helado));
    await db.update(supplies).set({ stockQty: 0 }).where(eq(supplies.id, IDS.conoU));
    const all = await listSupplies(deps());
    expect(all.map((s) => [s.name, s.status])).toEqual([["Cono de galleta", "agotado"], ["Helado base", "bajo"]]);
    expect((await getLowStockSupplies(deps())).map((s) => s.status)).toEqual(["agotado", "bajo"]);
  });

  it("createSupply con stock inicial deja un movimiento 'ingreso'", async () => {
    const s = await createSupply(deps(), { name: "Café", unit: "g", minQty: 500, initialStock: 300, userId: IDS.admin });
    expect(s).toMatchObject({ stockQty: 300, status: "bajo" });
    const mv = await listMovements(deps(), { supplyId: s.id });
    expect(mv.rows).toHaveLength(1);
    expect(mv.rows[0]).toMatchObject({ type: "ingreso", qty: 300, note: "Stock inicial", userName: "Admin" });
  });

  it("nombre único (sin distinguir mayúsculas) y validación", async () => {
    expect(await code(createSupply(deps(), { name: "helado BASE", unit: "g" }))).toBe("NOMBRE_DUPLICADO");
    expect(await code(createSupply(deps(), { name: "X", unit: "g" }))).toBe("DATOS_INVALIDOS");
    expect(await code(createSupply(deps(), { name: "Leche", unit: "kg" }))).toBe("DATOS_INVALIDOS");
    expect(await code(createSupply(deps(), { name: "Leche", unit: "ml", minQty: 1.5 }))).toBe("DATOS_INVALIDOS");
    expect(await code(createSupply(deps(), { name: "Leche", unit: "ml", minQty: -1 }))).toBe("DATOS_INVALIDOS");
    expect(await code(createSupply(deps(), { name: "Leche", unit: "ml", initialStock: 5 }))).toBe("USUARIO_INVALIDO");
  });

  it("updateSupply: edita mínimo/costo/nombre, rechaza duplicado y bloquea la unidad con historial", async () => {
    const u = await updateSupply(deps(), { supplyId: IDS.helado, name: "Helado premium", unit: "g", minQty: 300, costPerUnitMilliCents: 500 });
    expect(u).toMatchObject({ name: "Helado premium", minQty: 300, costPerUnitMilliCents: 500, stockQty: 1000 });
    expect(await code(updateSupply(deps(), { supplyId: IDS.helado, name: "Cono de galleta", unit: "g", minQty: 0, costPerUnitMilliCents: 0 }))).toBe("NOMBRE_DUPLICADO");
    expect(await code(updateSupply(deps(), { supplyId: IDS.helado, name: "Helado premium", unit: "ml", minQty: 0, costPerUnitMilliCents: 0 }))).toBe("UNIDAD_BLOQUEADA");
    const libre = await createSupply(deps(), { name: "Sirope", unit: "ml" });
    expect((await updateSupply(deps(), { supplyId: libre.id, name: "Sirope", unit: "g", minQty: 0, costPerUnitMilliCents: 0 })).unit).toBe("g");
    expect(await code(updateSupply(deps(), { supplyId: "nope", name: "Zzz", unit: "g", minQty: 0, costPerUnitMilliCents: 0 }))).toBe("INSUMO_NO_ENCONTRADO");
  });
});

describe("ingreso y ajuste", () => {
  it("receiveStock suma y registra el movimiento", async () => {
    const r = await receiveStock(deps(), { supplyId: IDS.helado, qty: 500, note: "Factura prov. 12", userId: IDS.admin });
    expect(r).toMatchObject({ delta: 500, stockQty: 1500 });
    const { rows } = await listMovements(deps(), { type: "ingreso" });
    expect(rows[0]).toMatchObject({ qty: 500, note: "Factura prov. 12", supplyName: "Helado base", userName: "Admin", invoiceId: null });
  });

  it("receiveStock rechaza cantidades no enteras, <=0, insumo o usuario inexistente", async () => {
    for (const q of [0, -5, 1.5, NaN, "10"]) {
      expect(await code(receiveStock(deps(), { supplyId: IDS.helado, qty: q, userId: IDS.admin }))).toBe("DATOS_INVALIDOS");
    }
    expect(await code(receiveStock(deps(), { supplyId: "nope", qty: 5, userId: IDS.admin }))).toBe("INSUMO_NO_ENCONTRADO");
    expect(await code(receiveStock(deps(), { supplyId: IDS.helado, qty: 5, userId: "nadie" }))).toBe("USUARIO_INVALIDO");
    expect(await stock(IDS.helado)).toBe(1000);
  });

  it("adjustStock por delta (+/-) registra el delta con signo", async () => {
    await adjustStock(deps(), { supplyId: IDS.helado, mode: "delta", value: -200, reason: "Derrame en cocina", userId: IDS.admin });
    await adjustStock(deps(), { supplyId: IDS.helado, mode: "delta", value: 50, reason: "Encontrado en bodega", userId: IDS.admin });
    expect(await stock(IDS.helado)).toBe(850);
    const { rows } = await listMovements(deps(), { type: "ajuste" });
    expect(rows.map((r) => r.qty).sort((a, b) => a - b)).toEqual([-200, 50]);
  });

  it("adjustStock por conteo absoluto guarda la diferencia", async () => {
    const r = await adjustStock(deps(), { supplyId: IDS.helado, mode: "absolute", value: 640, reason: "Conteo físico", userId: IDS.admin });
    expect(r).toMatchObject({ delta: -360, stockQty: 640 });
    const { rows } = await listMovements(deps());
    expect(rows[0]).toMatchObject({ type: "ajuste", qty: -360 });
    expect(rows[0].note).toContain("Conteo físico");
    expect(await code(adjustStock(deps(), { supplyId: IDS.helado, mode: "absolute", value: 640, reason: "Mismo conteo", userId: IDS.admin }))).toBe("SIN_CAMBIOS");
    expect(await code(adjustStock(deps(), { supplyId: IDS.helado, mode: "absolute", value: -1, reason: "Conteo malo", userId: IDS.admin }))).toBe("DATOS_INVALIDOS");
  });

  it("el motivo es obligatorio (>= 5 caracteres)", async () => {
    for (const reason of [undefined, "", "  abc ", "1234"]) {
      expect(await code(adjustStock(deps(), { supplyId: IDS.helado, mode: "delta", value: 1, reason, userId: IDS.admin }))).toBe("DATOS_INVALIDOS");
    }
    expect(await stock(IDS.helado)).toBe(1000);
  });

  it("nunca deja el stock negativo: se rechaza sin efectos ni movimiento", async () => {
    expect(await code(adjustStock(deps(), { supplyId: IDS.helado, mode: "delta", value: -1001, reason: "Demasiado", userId: IDS.admin }))).toBe("STOCK_NEGATIVO");
    expect(await stock(IDS.helado)).toBe(1000);
    expect((await listMovements(deps())).total).toBe(0);
    await adjustStock(deps(), { supplyId: IDS.helado, mode: "delta", value: -1000, reason: "Se acabó todo", userId: IDS.admin });
    expect(await stock(IDS.helado)).toBe(0);
    // la BD también lo impide por CHECK
    await expect(db.update(supplies).set({ stockQty: -1 }).where(eq(supplies.id, IDS.helado))).rejects.toThrow();
  });

  it("dos ajustes simultáneos no pierden actualizaciones ni dejan negativos", async () => {
    const mk = (value: number) => adjustStock(deps(), { supplyId: IDS.helado, mode: "delta", value, reason: "Concurrente", userId: IDS.admin });
    const res = await Promise.allSettled([mk(-600), mk(-600)]);
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await stock(IDS.helado)).toBe(400);
    const res2 = await Promise.allSettled([mk(100), mk(200), mk(-50)]);
    expect(res2.every((r) => r.status === "fulfilled")).toBe(true);
    expect(await stock(IDS.helado)).toBe(650);
    await expectLedgerConsistent();
  });
});

describe("historial", () => {
  it("filtra por insumo, tipo y fechas, pagina y enlaza la factura de ventas y anulaciones", async () => {
    let t = 1_000_000;
    const d = { db, now: () => (t += 1000) };
    await receiveStock(d, { supplyId: IDS.helado, qty: 10, userId: IDS.admin });
    await receiveStock(d, { supplyId: IDS.conoU, qty: 5, userId: IDS.admin });
    const sale = await sell(IDS.cono);
    if (!sale.ok) throw new Error("venta");
    await voidInvoice(d, { invoiceId: sale.invoice.id, reason: "Error de cobro", userId: IDS.admin });

    expect((await listMovements(deps())).total).toBe(2 + 2 + 2);
    expect((await listMovements(deps(), { supplyId: IDS.conoU })).total).toBe(3);
    const ventas = await listMovements(deps(), { type: "venta" });
    expect(ventas.rows).toHaveLength(2);
    expect(ventas.rows.every((r) => r.qty < 0 && r.invoiceId === sale.invoice.id && r.invoiceLabel === sale.invoice.numberLabel)).toBe(true);
    const anul = await listMovements(deps(), { type: "anulacion" });
    expect(anul.rows.every((r) => r.qty > 0 && r.invoiceId === sale.invoice.id)).toBe(true);
    const pag = await listMovements(deps(), { limit: 4, offset: 4 });
    expect(pag).toMatchObject({ total: 6 });
    expect(pag.rows).toHaveLength(2);
    expect((await listMovements(deps(), { from: 1_000_000 + 1000, to: 1_000_000 + 2000 })).total).toBe(2);
  });
});

describe("invariante stock == suma de movimientos", () => {
  it("tras mezclar ingresos, ajustes, ventas y anulaciones", async () => {
    await receiveStock(deps(), { supplyId: IDS.helado, qty: 300, userId: IDS.admin });
    const s1 = await sell(IDS.cono, 3);
    const s2 = await sell(IDS.copa, 2);
    await adjustStock(deps(), { supplyId: IDS.conoU, mode: "delta", value: -2, reason: "Rotos en caja", userId: IDS.admin });
    if (!s1.ok || !s2.ok) throw new Error("ventas");
    await voidInvoice(deps(), { invoiceId: s1.invoice.id, reason: "Cliente se arrepintió", userId: IDS.admin });
    await adjustStock(deps(), { supplyId: IDS.helado, mode: "absolute", value: 777, reason: "Conteo de cierre", userId: IDS.admin });
    await receiveStock(deps(), { supplyId: IDS.conoU, qty: 4, userId: IDS.admin });
    expect(await stock(IDS.helado)).toBe(777);
    await expectLedgerConsistent();
  });
});

describe("recetas", () => {
  it("getRecipe / setRecipe reemplazan y permiten vaciar", async () => {
    expect((await getRecipe(deps(), IDS.cono)).map((r) => [r.supplyId, r.qty]).sort()).toEqual([[IDS.conoU, 1], [IDS.helado, 50]]);
    const r = await setRecipe(deps(), { productId: IDS.agua, items: [{ supplyId: IDS.helado, qty: 25 }] });
    expect(r).toMatchObject([{ supplyId: IDS.helado, name: "Helado base", unit: "g", qty: 25 }]);
    await setRecipe(deps(), { productId: IDS.agua, items: [{ supplyId: IDS.conoU, qty: 2 }] });
    expect((await getRecipe(deps(), IDS.agua)).map((x) => x.supplyId)).toEqual([IDS.conoU]);
    expect(await setRecipe(deps(), { productId: IDS.agua, items: [] })).toEqual([]);
  });

  it("valida: cantidades enteras >0, sin duplicados, insumo y producto reales; un error no altera la receta", async () => {
    const before = await getRecipe(deps(), IDS.cono);
    const bad = (items: unknown, productId: string = IDS.cono) => code(setRecipe(deps(), { productId, items }));
    expect(await bad([{ supplyId: IDS.helado, qty: 0 }])).toBe("DATOS_INVALIDOS");
    expect(await bad([{ supplyId: IDS.helado, qty: -3 }])).toBe("DATOS_INVALIDOS");
    expect(await bad([{ supplyId: IDS.helado, qty: 2.5 }])).toBe("DATOS_INVALIDOS");
    expect(await bad([{ supplyId: IDS.helado, qty: 1 }, { supplyId: IDS.helado, qty: 2 }])).toBe("INSUMO_DUPLICADO");
    expect(await bad([{ supplyId: "nope", qty: 1 }])).toBe("INSUMO_NO_ENCONTRADO");
    expect(await bad([{ supplyId: IDS.helado, qty: 1 }], "nope")).toBe("PRODUCTO_NO_ENCONTRADO");
    expect(await getRecipe(deps(), IDS.cono)).toEqual(before);
    expect((await db.select().from(recipeItems)).length).toBe(3);
  });

  it("una receta nueva afecta a la siguiente venta pero no a las pasadas", async () => {
    const s1 = await sell(IDS.copa); // 100 g
    expect(await stock(IDS.helado)).toBe(900);
    await setRecipe(deps(), { productId: IDS.copa, items: [{ supplyId: IDS.helado, qty: 250 }] });
    const s2 = await sell(IDS.copa); // 250 g
    expect(await stock(IDS.helado)).toBe(650);
    if (!s1.ok || !s2.ok) throw new Error("ventas");
    const ventas = (await listMovements(deps(), { type: "venta" })).rows.map((r) => r.qty).sort((a, b) => a - b);
    expect(ventas).toEqual([-250, -100]);
    // anular la venta antigua repone lo que realmente descontó (100), no la receta nueva
    await voidInvoice(deps(), { invoiceId: s1.invoice.id, reason: "Anulación antigua", userId: IDS.admin });
    expect(await stock(IDS.helado)).toBe(750);
    await expectLedgerConsistent();
  });

  it("sin stock suficiente no se vende tras cambiar la receta", async () => {
    await setRecipe(deps(), { productId: IDS.copa, items: [{ supplyId: IDS.helado, qty: 5000 }] });
    await expect(sell(IDS.copa)).rejects.toThrow(/Stock insuficiente/);
    expect(await stock(IDS.helado)).toBe(1000);
  });

  it("listProductsWithRecipeStatus marca los productos sin receta", async () => {
    const list = await listProductsWithRecipeStatus(deps());
    const by = Object.fromEntries(list.map((p) => [p.productId, p]));
    expect(by[IDS.cono]).toMatchObject({ itemCount: 2, hasRecipe: true, categoryName: "Helados" });
    expect(by[IDS.agua]).toMatchObject({ itemCount: 0, hasRecipe: false });
    expect(by[IDS.viejo].active).toBe(false);
    expect(list).toHaveLength(4);
  });
});
