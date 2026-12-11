/**
 * El tablero sigue consistente (pagos = total) con ventas que canjean el premio de fidelidad.
 * Archivo aparte: getDashboard lee con Promise.all sobre el cliente libSQL local y, justo después de
 * transacciones, puede dejar una conexión con bloqueo que molestaría a los siguientes reinicios de otra prueba.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { getDashboard } from "./dashboard";
import { createSale, voidInvoice } from "./sales";
import { createTestDb, IDS, resetFixtures } from "./test-fixtures";

let db: Db;
let cleanup: () => void;
beforeAll(async () => {
  const x = await createTestDb();
  db = x.db;
  cleanup = x.cleanup;
  await resetFixtures(db);
});
afterAll(() => cleanup());

describe("tablero con premio de fidelidad", () => {
  it("consistent sigue verdadero; los descuentos suman el premio y las anuladas no cuentan", async () => {
    let t = 1_700_000_000_000;
    const deps = () => ({ db, now: () => (t += 1000) });
    const sell = async (lines: { productId: string; qty: number }[], extra = {}) => {
      const r = await createSale(deps(), { cashierId: IDS.cashier, customerId: IDS.cliente, lines, payment: { method: "efectivo", receivedCents: 10_000 }, ...extra });
      if (!r.ok) throw new Error("debía aprobarse");
      return r;
    };
    for (let i = 0; i < 10; i++) await sell([{ productId: IDS.agua, qty: 1 }]);
    await sell([{ productId: IDS.cono, qty: 1 }, { productId: IDS.agua, qty: 1 }], { loyaltyRedemption: { productId: IDS.cono } });
    const extra = await sell([{ productId: IDS.agua, qty: 1 }]);
    await voidInvoice(deps(), { invoiceId: extra.invoice.id, userId: IDS.admin, reason: "Cliente se arrepintió" });

    const dash = await getDashboard({ db }, { from: 1_700_000_000_000 - 1000, to: t + 1000 });
    // 10 aguas (100 + IVA 15 = 115) + venta con premio (subtotal 300, descuento 200, IVA 15, total 115)
    expect(dash.sales).toMatchObject({ count: 11, subtotalCents: 1300, discountCents: 200, taxCents: 165, totalCents: 1265 });
    expect(dash.sales.subtotalCents - dash.sales.discountCents + dash.sales.taxCents).toBe(dash.sales.totalCents);
    expect(dash.voided.count).toBe(1);
    expect(dash.consistent).toBe(true);
  });
});
