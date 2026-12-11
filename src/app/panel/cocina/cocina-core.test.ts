import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { sales } from "@/lib/db/schema";
import { createSale } from "@/lib/services/sales";
import { createTestDb, IDS, resetFixtures } from "@/lib/services/test-fixtures";
import { runAdvanceFulfillment } from "./cocina-core";

let db: Db;
let cleanup: () => void;
beforeAll(async () => {
  const t = await createTestDb();
  db = t.db;
  cleanup = t.cleanup;
});
afterAll(() => cleanup());
beforeEach(() => resetFixtures(db));

const as = (role: "admin" | "cajero") => ({ db, actor: { id: role === "admin" ? IDS.admin : IDS.cashier, role } });
async function newSale() {
  const r = await createSale({ db }, { cashierId: IDS.cashier, lines: [{ productId: IDS.agua, qty: 1 }], payment: { method: "efectivo", receivedCents: 500 } });
  if (!r.ok) throw new Error("debía aprobarse");
  return r.sale.id;
}
const snapshot = async () => JSON.stringify(await db.select().from(sales));

describe("runAdvanceFulfillment", () => {
  it("el cajero y el admin avanzan el pedido; el doble envío es ok sin cambios", async () => {
    const id = await newSale();
    expect(await runAdvanceFulfillment(as("cajero"), { saleId: id, to: "lista" })).toEqual({ ok: true, saleId: id, status: "lista", changed: true });
    expect(await runAdvanceFulfillment(as("cajero"), { saleId: id, to: "lista" })).toMatchObject({ ok: true, changed: false });
    expect(await runAdvanceFulfillment(as("admin"), { saleId: id, to: "entregada" })).toMatchObject({ ok: true, status: "entregada" });
  });

  it("sin sesión 401 y rol inexistente 403, sin escribir nada", async () => {
    const id = await newSale();
    const before = await snapshot();
    expect(await runAdvanceFulfillment({ db, actor: null }, { saleId: id, to: "lista" })).toMatchObject({ ok: false, kind: "no_autorizado", status: 401 });
    expect(await runAdvanceFulfillment({ db, actor: { id: "x", role: "hacker" as never } }, { saleId: id, to: "lista" })).toMatchObject({ ok: false, kind: "no_autorizado", status: 403 });
    expect(await snapshot()).toBe(before);
  });

  it("devuelve errores de validación y de dominio sin lanzar", async () => {
    const id = await newSale();
    expect(await runAdvanceFulfillment(as("cajero"), null)).toMatchObject({ ok: false, kind: "validacion", code: "DATOS_INVALIDOS" });
    expect(await runAdvanceFulfillment(as("cajero"), { saleId: 42, to: "lista" })).toMatchObject({ ok: false, code: "DATOS_INVALIDOS" });
    expect(await runAdvanceFulfillment(as("cajero"), { saleId: id, to: "cocinando" })).toMatchObject({ ok: false, code: "DATOS_INVALIDOS" });
    expect(await runAdvanceFulfillment(as("cajero"), { saleId: id, to: "entregada" })).toMatchObject({ ok: false, code: "TRANSICION_INVALIDA" });
    expect(await runAdvanceFulfillment(as("cajero"), { saleId: "nope", to: "lista" })).toMatchObject({ ok: false, code: "VENTA_NO_ENCONTRADA" });
  });
});
