import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { getInvoiceDetail, listInvoices } from "./invoices";
import { createSale, voidInvoice } from "./sales";
import { createTestDb, IDS, resetFixtures } from "./test-fixtures";

let db: Db;
let cleanup: () => void;
let t = 1_700_000_000_000;

beforeAll(async () => {
  const x = await createTestDb();
  db = x.db;
  cleanup = x.cleanup;
});
afterAll(() => cleanup());
beforeEach(async () => {
  await resetFixtures(db);
  t = 1_700_000_000_000;
});

const deps = () => ({ db, now: () => (t += 1000) });

async function sell(productId: string, qty: number) {
  const r = await createSale(deps(), {
    cashierId: IDS.cashier,
    lines: [{ productId, qty }],
    payment: { method: "efectivo", receivedCents: 10_000 },
  });
  if (!r.ok) throw new Error("debía aprobarse");
  return r;
}

describe("getInvoiceDetail", () => {
  it("devuelve factura, cliente, ítems, pagos y totales", async () => {
    const r = await sell(IDS.cono, 2); // 400 + IVA 60 = 460
    const d = await getInvoiceDetail({ db }, r.invoice.id);
    expect(d).not.toBeNull();
    expect(d!.invoice.numberLabel).toBe("001-001-000000001");
    expect(d!.customer.name).toBe("Consumidor final");
    expect(d!.cashier.name).toBe("Cajero");
    expect(d!.items).toHaveLength(1);
    expect(d!.items[0]).toMatchObject({ name: "Cono", qty: 2, unitPriceCents: 200 });
    expect(d!.payments).toHaveLength(1);
    expect(d!.payments[0]).toMatchObject({ method: "efectivo", status: "aprobado", changeCents: 9540 });
    expect(d!.totals).toEqual({
      subtotalCents: 400,
      discountCents: 0,
      baseCents: 400,
      taxCents: 60,
      totalCents: 460,
      ivaBps: 1500,
    });
  });

  it("null si no existe", async () => {
    expect(await getInvoiceDetail({ db }, "nope")).toBeNull();
  });
});

describe("listInvoices", () => {
  it("lista, filtra por estado y fechas, y pagina (más recientes primero)", async () => {
    const a = await sell(IDS.agua, 1);
    const b = await sell(IDS.agua, 1);
    await sell(IDS.agua, 1);
    await voidInvoice(deps(), { invoiceId: b.invoice.id, reason: "Motivo válido", userId: IDS.admin });

    const all = await listInvoices({ db }, { limit: 10, offset: 0 });
    expect(all.total).toBe(3);
    expect(all.rows.map((r) => r.number)).toEqual([3, 2, 1]);
    expect(all.rows[0]).toMatchObject({ customerName: "Consumidor final", totalCents: 115, status: "emitida" });

    const voided = await listInvoices({ db }, { status: "anulada", limit: 10, offset: 0 });
    expect(voided.rows.map((r) => r.id)).toEqual([b.invoice.id]);

    const page = await listInvoices({ db }, { limit: 1, offset: 1 });
    expect(page.rows.map((r) => r.number)).toEqual([2]);
    expect(page.total).toBe(3);

    const range = await listInvoices({ db }, { from: a.invoice.createdAt, to: a.invoice.createdAt, limit: 10, offset: 0 });
    expect(range.rows.map((r) => r.id)).toEqual([a.invoice.id]);
    expect(range.total).toBe(1);
  });
});
