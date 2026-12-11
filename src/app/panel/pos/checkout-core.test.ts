import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { paymentAttempts, sales, supplies } from "@/lib/db/schema";
import { createTestDb, IDS, resetFixtures } from "@/lib/services/test-fixtures";
import { runCheckout, runLookupCustomer, runSaveCustomer } from "./checkout-core";

let db: Db;
let cleanup: () => void;

beforeAll(async () => {
  const t = await createTestDb();
  db = t.db;
  cleanup = t.cleanup;
});
afterAll(() => cleanup());
beforeEach(() => resetFixtures(db, { helado: 120, cono: 10 }));

const deps = () => ({ db, now: () => 1_700_000_000_000 });
const lines = [{ productId: IDS.cono, qty: 2 }];
const count = async (t: string) => Number((await db.all<{ n: number }>(sql.raw(`SELECT COUNT(*) AS n FROM ${t}`)))[0].n);

describe("runCheckout", () => {
  it("vende en efectivo y devuelve factura, totales y vuelto del servidor", async () => {
    const r = await runCheckout(deps(), IDS.cashier, { lines, payment: { method: "efectivo", receivedCents: 1000 } });
    expect(r).toMatchObject({ ok: true, subtotalCents: 400, taxCents: 60, totalCents: 460, changeCents: 540, method: "efectivo" });
    if (r.ok) expect(r.invoiceLabel).toBe("001-001-000000001");
    expect(await count("sales")).toBe(1);
  });

  it("ignora precios y totales que el cliente intente colar", async () => {
    const r = await runCheckout(deps(), IDS.cashier, {
      lines: [{ productId: IDS.cono, qty: 1, priceCents: 1, unitPriceCents: 1 }],
      totalCents: 1,
      payment: { method: "efectivo", receivedCents: 1000 },
    });
    expect(r).toMatchObject({ ok: true, totalCents: 230 });
  });

  it("tarjeta 0000 se rechaza sin cerrar la venta y deja el intento", async () => {
    const r = await runCheckout(deps(), IDS.cashier, { lines, payment: { method: "tarjeta", last4: "0000" } });
    expect(r).toMatchObject({ ok: false, kind: "rechazado" });
    expect(await count("sales")).toBe(0);
    expect(await db.select().from(paymentAttempts).where(eq(paymentAttempts.status, "rechazado"))).toHaveLength(1);
  });

  it("transferencia sin confirmar queda pendiente; confirmada cierra", async () => {
    const p = await runCheckout(deps(), IDS.cashier, { lines, payment: { method: "transferencia", reference: "TR-1234", confirmed: false } });
    expect(p).toMatchObject({ ok: false, kind: "pendiente" });
    const ok = await runCheckout(deps(), IDS.cashier, { lines, payment: { method: "transferencia", reference: "TR-1234", confirmed: true } });
    expect(ok.ok).toBe(true);
  });

  it("sin stock devuelve la lista de faltantes y no descuenta nada", async () => {
    const r = await runCheckout(deps(), IDS.cashier, {
      lines: [{ productId: IDS.cono, qty: 3 }],
      payment: { method: "efectivo", receivedCents: 5000 },
    });
    expect(r).toMatchObject({ ok: false, kind: "sin_stock" });
    if (!r.ok && r.kind === "sin_stock") expect(r.shortages[0]).toMatchObject({ supplyName: "Helado base", needed: 150, available: 120, products: ["Cono"] });
    expect(await count("sales")).toBe(0);
    expect((await db.select().from(supplies).where(eq(supplies.id, IDS.helado)))[0].stockQty).toBe(120);
  });

  it("errores de validación y de dominio son tipados", async () => {
    expect(await runCheckout(deps(), IDS.cashier, { lines: [], payment: { method: "efectivo", receivedCents: 1 } })).toMatchObject({ ok: false, kind: "validacion" });
    expect(await runCheckout(deps(), IDS.cashier, { lines, payment: { method: "tarjeta", last4: "12345678" } })).toMatchObject({ ok: false, kind: "validacion" });
    expect(await runCheckout(deps(), IDS.cashier, { lines, payment: { method: "efectivo", receivedCents: 10 } })).toMatchObject({ ok: false, kind: "validacion", code: "EFECTIVO_INSUFICIENTE" });
    expect(await runCheckout(deps(), IDS.cashier, { lines, payment: { method: "transferencia", reference: "x", confirmed: true } })).toMatchObject({ ok: false, kind: "validacion", code: "REFERENCIA_INVALIDA" });
    expect(await runCheckout(deps(), "no-existe", { lines, payment: { method: "efectivo", receivedCents: 1000 } })).toMatchObject({ ok: false, kind: "validacion", code: "CAJERO_INVALIDO" });
    expect(await count("sales")).toBe(0);
  });

  it("factura al cliente indicado", async () => {
    const r = await runCheckout(deps(), IDS.cashier, { lines, customerId: IDS.cliente, payment: { method: "efectivo", receivedCents: 1000 } });
    expect(r.ok).toBe(true);
    expect((await db.select().from(sales))[0].customerId).toBe(IDS.cliente);
  });

  it("idempotencia: reintentar con la misma clave devuelve la misma factura y no duplica", async () => {
    const body = { lines, payment: { method: "efectivo", receivedCents: 1000 }, idempotencyKey: "pos-key-0000000001" };
    const a = await runCheckout(deps(), IDS.cashier, body);
    const b = await runCheckout(deps(), IDS.cashier, body);
    if (!a.ok || !b.ok) throw new Error("debían aprobarse");
    expect(a.replayed).toBe(false);
    expect(b.replayed).toBe(true);
    expect(b.saleId).toBe(a.saleId);
    expect(b.invoiceLabel).toBe(a.invoiceLabel);
    expect(b.totalCents).toBe(a.totalCents);
    expect(b.changeCents).toBe(a.changeCents);
    expect(await count("sales")).toBe(1);
    expect(await count("stock_movements")).toBe(2);
  });

  it("idempotencia: misma clave con otro carrito es error de validación; clave mal formada se rechaza", async () => {
    const key = "pos-key-0000000002";
    await runCheckout(deps(), IDS.cashier, { lines, payment: { method: "efectivo", receivedCents: 1000 }, idempotencyKey: key });
    const other = await runCheckout(deps(), IDS.cashier, {
      lines: [{ productId: IDS.cono, qty: 1 }],
      payment: { method: "efectivo", receivedCents: 1000 },
      idempotencyKey: key,
    });
    expect(other).toMatchObject({ ok: false, kind: "validacion", code: "CLAVE_IDEMPOTENCIA_EN_USO" });
    const bad = await runCheckout(deps(), IDS.cashier, { lines, payment: { method: "efectivo", receivedCents: 1000 }, idempotencyKey: "x" });
    expect(bad).toMatchObject({ ok: false, kind: "validacion", code: "DATOS_INVALIDOS" });
    expect(await count("sales")).toBe(1);
  });
});

describe("clientes", () => {
  it("lookup y save", async () => {
    expect(await runLookupCustomer({ db }, "1000000001")).toMatchObject({ ok: true, customer: { name: "Cliente de prueba" } });
    expect(await runLookupCustomer({ db }, "1000000009")).toEqual({ ok: true, customer: null });
    expect(await runLookupCustomer({ db }, "12")).toMatchObject({ ok: false });
    expect(await runSaveCustomer({ db }, { docNumber: "1000000007", name: "Luis" })).toMatchObject({ ok: true, customer: { docType: "cedula" } });
    expect(await runSaveCustomer({ db }, { docNumber: "1000000007", name: "Luis" })).toMatchObject({ ok: false });
    expect(await runSaveCustomer({ db }, { docNumber: "1000000008", name: "" })).toMatchObject({ ok: false });
  });
});
