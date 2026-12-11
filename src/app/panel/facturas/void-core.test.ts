import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { invoices, supplies } from "@/lib/db/schema";
import type { SessionUser } from "@/lib/auth/session-user";
import { createSale } from "@/lib/services/sales";
import { createTestDb, IDS, resetFixtures } from "@/lib/services/test-fixtures";
import { voidInvoiceCore } from "./void-core";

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

async function sellCono() {
  const r = await createSale(
    { db },
    { cashierId: IDS.cashier, lines: [{ productId: IDS.cono, qty: 2 }], payment: { method: "efectivo", receivedCents: 10_000 } },
  );
  if (!r.ok) throw new Error("debía aprobarse");
  return r.invoice;
}
const stock = async (id: string) => (await db.select().from(supplies).where(eq(supplies.id, id)))[0].stockQty;
const status = async (id: string) => (await db.select().from(invoices).where(eq(invoices.id, id)))[0].status;

describe("voidInvoiceCore", () => {
  it("el admin anula y el stock se repone", async () => {
    const inv = await sellCono();
    expect(await stock(IDS.helado)).toBe(900);
    expect(await stock(IDS.conoU)).toBe(8);
    const r = await voidInvoiceCore({ db }, admin, { invoiceId: inv.id, reason: "Error de cobro" });
    expect(r).toMatchObject({ ok: true, numberLabel: "001-001-000000001", restoredCount: 2 });
    expect(await stock(IDS.helado)).toBe(1000);
    expect(await stock(IDS.conoU)).toBe(10);
    expect(await status(inv.id)).toBe("anulada");
  });

  it("el cajero recibe 403 y no hay efectos", async () => {
    const inv = await sellCono();
    const r = await voidInvoiceCore({ db }, cajero, { invoiceId: inv.id, reason: "Intento de cajero" });
    expect(r).toMatchObject({ ok: false, status: 403 });
    expect(await status(inv.id)).toBe("emitida");
    expect(await stock(IDS.helado)).toBe(900);
  });

  it("sin sesión recibe 401", async () => {
    const inv = await sellCono();
    expect(await voidInvoiceCore({ db }, null, { invoiceId: inv.id, reason: "Sin sesión" })).toMatchObject({ ok: false, status: 401 });
  });

  it("la doble anulación falla (409) y no repone dos veces", async () => {
    const inv = await sellCono();
    await voidInvoiceCore({ db }, admin, { invoiceId: inv.id, reason: "Primera vez" });
    const r = await voidInvoiceCore({ db }, admin, { invoiceId: inv.id, reason: "Segunda vez" });
    expect(r).toMatchObject({ ok: false, status: 409 });
    expect(await stock(IDS.helado)).toBe(1000);
  });

  it("un motivo corto o ausente falla (400) sin efectos", async () => {
    const inv = await sellCono();
    expect(await voidInvoiceCore({ db }, admin, { invoiceId: inv.id, reason: " abc " })).toMatchObject({ ok: false, status: 400 });
    expect(await voidInvoiceCore({ db }, admin, { invoiceId: inv.id })).toMatchObject({ ok: false, status: 400 });
    expect(await status(inv.id)).toBe("emitida");
  });

  it("factura inexistente: 404", async () => {
    expect(await voidInvoiceCore({ db }, admin, { invoiceId: "nope", reason: "Motivo válido" })).toMatchObject({ ok: false, status: 404 });
  });
});
