import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { invoices, sales } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { advanceFulfillment, listKitchenOrders, RECENT_DELIVERED_MS } from "./kitchen";
import { createSale, voidInvoice } from "./sales";
import { createTestDb, IDS, resetFixtures } from "./test-fixtures";

let db: Db;
let cleanup: () => void;
const T0 = 1_700_000_000_000;
let t = T0;

beforeAll(async () => {
  const x = await createTestDb();
  db = x.db;
  cleanup = x.cleanup;
});
afterAll(() => cleanup());
beforeEach(async () => {
  await resetFixtures(db);
  t = T0;
});

const deps = () => ({ db, now: () => t });
const cashier = { id: IDS.cashier, role: "cajero" as const };
const admin = { id: IDS.admin, role: "admin" as const };

async function sell(lines: { productId: string; qty: number }[], customerId?: string) {
  const r = await createSale(deps(), {
    cashierId: IDS.cashier,
    customerId,
    lines,
    payment: { method: "efectivo", receivedCents: 10_000 },
  });
  if (!r.ok) throw new Error("debía aprobarse");
  return r;
}
const statusOf = async (saleId: string) =>
  (await db.select().from(sales).where(eq(sales.id, saleId)))[0];
const board = () => listKitchenOrders(deps());

describe("listKitchenOrders", () => {
  it("las ventas nuevas entran 'en_preparacion', más antiguas primero, con ítems agrupados y minutos", async () => {
    const a = await sell([{ productId: IDS.cono, qty: 2 }, { productId: IDS.copa, qty: 1 }], IDS.cliente);
    t += 3 * 60_000;
    const b = await sell([{ productId: IDS.agua, qty: 1 }]);
    t += 2 * 60_000 + 30_000;
    const bd = await board();
    expect(bd.listas).toEqual([]);
    expect(bd.entregadas).toEqual([]);
    expect(bd.enPreparacion.map((o) => o.saleId)).toEqual([a.sale.id, b.sale.id]);
    const [o1, o2] = bd.enPreparacion;
    expect(o1).toMatchObject({
      status: "en_preparacion",
      customerName: "Cliente de prueba",
      invoiceLabel: "001-001-000000001",
      shortLabel: "#1",
      minutes: 5,
      updatedAt: null,
    });
    expect(o1.items).toEqual([{ name: "Cono", qty: 2 }, { name: "Copa", qty: 1 }]);
    expect(o2).toMatchObject({ customerName: "Consumidor final", shortLabel: "#2", minutes: 2 });
  });

  it("agrupa por nombre las líneas repetidas de una venta (componentes del armador)", async () => {
    const r = await sell([{ productId: IDS.cono, qty: 1 }, { productId: IDS.cono, qty: 2 }, { productId: IDS.agua, qty: 1 }]);
    const [o] = (await board()).enPreparacion;
    expect(o.saleId).toBe(r.sale.id);
    expect(o.items.find((i) => i.name === "Cono")?.qty).toBe(3);
    expect(o.items).toHaveLength(2);
  });

  it("reparte por estado y las entregadas solo cuentan 30 min (más reciente primero)", async () => {
    const a = await sell([{ productId: IDS.agua, qty: 1 }]);
    const b = await sell([{ productId: IDS.agua, qty: 1 }]);
    const c = await sell([{ productId: IDS.agua, qty: 1 }]);
    await advanceFulfillment(deps(), { saleId: a.sale.id, to: "lista" }, cashier);
    await advanceFulfillment(deps(), { saleId: b.sale.id, to: "lista" }, cashier);
    t += 1000;
    await advanceFulfillment(deps(), { saleId: b.sale.id, to: "entregada" }, cashier);
    t += 1000;
    await advanceFulfillment(deps(), { saleId: a.sale.id, to: "entregada" }, cashier);
    let bd = await board();
    expect(bd.enPreparacion.map((o) => o.saleId)).toEqual([c.sale.id]);
    expect(bd.entregadas.map((o) => o.saleId)).toEqual([a.sale.id, b.sale.id]);
    t += RECENT_DELIVERED_MS + 1000;
    bd = await board();
    expect(bd.entregadas).toEqual([]);
    expect(bd.enPreparacion).toHaveLength(1);
  });

  it("las ventas previas a la migración ('entregada' sin fecha) solo aparecen como contexto reciente", async () => {
    const old = await sell([{ productId: IDS.agua, qty: 1 }]);
    await db.update(sales).set({ fulfillmentStatus: "entregada", fulfillmentUpdatedAt: null }).where(eq(sales.id, old.sale.id));
    expect((await board()).entregadas.map((o) => o.saleId)).toEqual([old.sale.id]);
    t += RECENT_DELIVERED_MS + 60_000;
    const bd = await board();
    expect(bd.entregadas).toEqual([]);
    expect(bd.enPreparacion).toEqual([]);
  });

  it("una venta anulada sale del tablero sin cambiar su estado", async () => {
    const a = await sell([{ productId: IDS.agua, qty: 1 }]);
    const b = await sell([{ productId: IDS.agua, qty: 1 }]);
    await advanceFulfillment(deps(), { saleId: b.sale.id, to: "lista" }, cashier);
    await voidInvoice(deps(), { invoiceId: a.invoice.id, reason: "Error de caja", userId: IDS.admin });
    await voidInvoice(deps(), { invoiceId: b.invoice.id, reason: "Error de caja", userId: IDS.admin });
    const bd = await board();
    expect([...bd.enPreparacion, ...bd.listas, ...bd.entregadas]).toEqual([]);
    expect((await statusOf(a.sale.id)).fulfillmentStatus).toBe("en_preparacion");
    expect((await statusOf(b.sale.id)).fulfillmentStatus).toBe("lista");
  });
});

describe("advanceFulfillment", () => {
  it("avanza un paso, guarda la hora y es idempotente (doble clic)", async () => {
    const a = await sell([{ productId: IDS.agua, qty: 1 }]);
    t += 5000;
    expect(await advanceFulfillment(deps(), { saleId: a.sale.id, to: "lista" }, cashier)).toEqual({
      saleId: a.sale.id,
      status: "lista",
      changed: true,
    });
    expect(await statusOf(a.sale.id)).toMatchObject({ fulfillmentStatus: "lista", fulfillmentUpdatedAt: t });
    const at = t;
    t += 5000;
    expect(await advanceFulfillment(deps(), { saleId: a.sale.id, to: "lista" }, admin)).toMatchObject({ status: "lista", changed: false });
    expect((await statusOf(a.sale.id)).fulfillmentUpdatedAt).toBe(at); // no reescribió
    await advanceFulfillment(deps(), { saleId: a.sale.id, to: "entregada" }, cashier);
    expect(await advanceFulfillment(deps(), { saleId: a.sale.id, to: "entregada" }, cashier)).toMatchObject({ changed: false });
  });

  it("no salta ni retrocede", async () => {
    const a = await sell([{ productId: IDS.agua, qty: 1 }]);
    await expect(advanceFulfillment(deps(), { saleId: a.sale.id, to: "entregada" }, cashier)).rejects.toMatchObject({ code: "TRANSICION_INVALIDA" });
    await advanceFulfillment(deps(), { saleId: a.sale.id, to: "lista" }, cashier);
    await expect(advanceFulfillment(deps(), { saleId: a.sale.id, to: "en_preparacion" }, cashier)).rejects.toMatchObject({ code: "TRANSICION_INVALIDA" });
    await advanceFulfillment(deps(), { saleId: a.sale.id, to: "entregada" }, cashier);
    await expect(advanceFulfillment(deps(), { saleId: a.sale.id, to: "lista" }, admin)).rejects.toMatchObject({ code: "TRANSICION_INVALIDA" });
    await expect(advanceFulfillment(deps(), { saleId: a.sale.id, to: "en_preparacion" }, admin)).rejects.toMatchObject({ code: "TRANSICION_INVALIDA" });
    expect((await statusOf(a.sale.id)).fulfillmentStatus).toBe("entregada");
  });

  it("rechaza venta inexistente, anulada, estado inválido y rol sin permiso", async () => {
    const a = await sell([{ productId: IDS.agua, qty: 1 }]);
    await expect(advanceFulfillment(deps(), { saleId: "nope", to: "lista" }, cashier)).rejects.toMatchObject({ code: "VENTA_NO_ENCONTRADA" });
    await expect(advanceFulfillment(deps(), { saleId: a.sale.id, to: "x" as never }, cashier)).rejects.toMatchObject({ code: "DATOS_INVALIDOS" });
    await expect(advanceFulfillment(deps(), { saleId: a.sale.id, to: "lista" }, { id: "x", role: "hacker" as never })).rejects.toMatchObject({ code: "SIN_PERMISO" });
    await voidInvoice(deps(), { invoiceId: a.invoice.id, reason: "Error de caja", userId: IDS.admin });
    await expect(advanceFulfillment(deps(), { saleId: a.sale.id, to: "lista" }, cashier)).rejects.toMatchObject({ code: "VENTA_ANULADA" });
    expect((await statusOf(a.sale.id)).fulfillmentStatus).toBe("en_preparacion");
  });

  it("la base impide estados fuera del conjunto (CHECK)", async () => {
    const a = await sell([{ productId: IDS.agua, qty: 1 }]);
    await expect(db.update(sales).set({ fulfillmentStatus: "cocinando" as never }).where(eq(sales.id, a.sale.id))).rejects.toThrow();
  });
});

describe("createSale", () => {
  it("crea la venta 'en_preparacion' sin cambiar el contrato (factura, total, replay)", async () => {
    const key = "kitchen-test-key-0001";
    const input = { cashierId: IDS.cashier, lines: [{ productId: IDS.agua, qty: 1 }], payment: { method: "efectivo" as const, receivedCents: 500 }, idempotencyKey: key };
    const r = await createSale(deps(), input);
    if (!r.ok) throw new Error("debía aprobarse");
    expect(r.sale).toMatchObject({ status: "completada", fulfillmentStatus: "en_preparacion", fulfillmentUpdatedAt: null, totalCents: 115 });
    const again = await createSale(deps(), input);
    expect(again).toMatchObject({ ok: true, replayed: true });
    expect((await db.select().from(sales))).toHaveLength(1);
    expect((await db.select().from(invoices))).toHaveLength(1);
  });
});
