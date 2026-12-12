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

const CASHIER = { id: IDS.cashier, role: "cajero" } as const;
const ADMIN = { id: IDS.admin, role: "admin" } as const;
const deps = () => ({ db, now: () => 1_700_000_000_000 });
const lines = [{ productId: IDS.cono, qty: 2 }];
const count = async (t: string) => Number((await db.all<{ n: number }>(sql.raw(`SELECT COUNT(*) AS n FROM ${t}`)))[0].n);

describe("runCheckout", () => {
  it("vende en efectivo y devuelve factura, totales y vuelto del servidor", async () => {
    const r = await runCheckout(deps(), CASHIER, { lines, payment: { method: "efectivo", receivedCents: 1000 } });
    expect(r).toMatchObject({ ok: true, subtotalCents: 400, taxCents: 60, totalCents: 460, changeCents: 540, method: "efectivo" });
    if (r.ok) expect(r.invoiceLabel).toBe("001-001-000000001");
    expect(await count("sales")).toBe(1);
  });

  it("ignora precios y totales que el cliente intente colar", async () => {
    const r = await runCheckout(deps(), CASHIER, {
      lines: [{ productId: IDS.cono, qty: 1, priceCents: 1, unitPriceCents: 1 }],
      totalCents: 1,
      payment: { method: "efectivo", receivedCents: 1000 },
    });
    expect(r).toMatchObject({ ok: true, totalCents: 230 });
  });

  it("tarjeta 0000 se rechaza sin cerrar la venta y deja el intento", async () => {
    const r = await runCheckout(deps(), CASHIER, { lines, payment: { method: "tarjeta", last4: "0000" } });
    expect(r).toMatchObject({ ok: false, kind: "rechazado" });
    expect(await count("sales")).toBe(0);
    expect(await db.select().from(paymentAttempts).where(eq(paymentAttempts.status, "rechazado"))).toHaveLength(1);
  });

  it("transferencia sin confirmar queda pendiente; confirmada cierra", async () => {
    const p = await runCheckout(deps(), CASHIER, { lines, payment: { method: "transferencia", reference: "TR-1234", confirmed: false } });
    expect(p).toMatchObject({ ok: false, kind: "pendiente" });
    const ok = await runCheckout(deps(), CASHIER, { lines, payment: { method: "transferencia", reference: "TR-1234", confirmed: true } });
    expect(ok.ok).toBe(true);
  });

  it("sin stock devuelve la lista de faltantes y no descuenta nada", async () => {
    const r = await runCheckout(deps(), CASHIER, {
      lines: [{ productId: IDS.cono, qty: 3 }],
      payment: { method: "efectivo", receivedCents: 5000 },
    });
    expect(r).toMatchObject({ ok: false, kind: "sin_stock" });
    if (!r.ok && r.kind === "sin_stock") expect(r.shortages[0]).toMatchObject({ supplyName: "Helado base", needed: 150, available: 120, products: ["Cono"] });
    expect(await count("sales")).toBe(0);
    expect((await db.select().from(supplies).where(eq(supplies.id, IDS.helado)))[0].stockQty).toBe(120);
  });

  it("errores de validación y de dominio son tipados", async () => {
    expect(await runCheckout(deps(), CASHIER, { lines: [], payment: { method: "efectivo", receivedCents: 1 } })).toMatchObject({ ok: false, kind: "validacion" });
    expect(await runCheckout(deps(), CASHIER, { lines, payment: { method: "tarjeta", last4: "12345678" } })).toMatchObject({ ok: false, kind: "validacion" });
    expect(await runCheckout(deps(), CASHIER, { lines, payment: { method: "efectivo", receivedCents: 10 } })).toMatchObject({ ok: false, kind: "validacion", code: "EFECTIVO_INSUFICIENTE" });
    expect(await runCheckout(deps(), CASHIER, { lines, payment: { method: "transferencia", reference: "x", confirmed: true } })).toMatchObject({ ok: false, kind: "validacion", code: "REFERENCIA_INVALIDA" });
    expect(await runCheckout(deps(), { id: "no-existe", role: "cajero" }, { lines, payment: { method: "efectivo", receivedCents: 1000 } })).toMatchObject({ ok: false, kind: "validacion", code: "CAJERO_INVALIDO" });
    expect(await count("sales")).toBe(0);
  });

  it("factura al cliente indicado", async () => {
    const r = await runCheckout(deps(), CASHIER, { lines, customerId: IDS.cliente, payment: { method: "efectivo", receivedCents: 1000 } });
    expect(r.ok).toBe(true);
    expect((await db.select().from(sales))[0].customerId).toBe(IDS.cliente);
  });

  it("idempotencia: reintentar con la misma clave devuelve la misma factura y no duplica", async () => {
    const body = { lines, payment: { method: "efectivo", receivedCents: 1000 }, idempotencyKey: "pos-key-0000000001" };
    const a = await runCheckout(deps(), CASHIER, body);
    const b = await runCheckout(deps(), CASHIER, body);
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

  it("E15: un fallo del servidor a mitad del cobro no deja nada; 'Reintentar' con la MISMA clave vende una sola vez", async () => {
    const body = { lines, payment: { method: "efectivo", receivedCents: 1000 }, idempotencyKey: "pos-retry-00000001" };
    const stockBefore = (await db.select().from(supplies)).map((s) => [s.id, s.stockQty]);
    // El reloj falla dentro de la transacción (simula una caída de la BD/servidor durante la escritura).
    let calls = 0;
    const flaky = { db, now: () => (++calls === 1 ? (() => { throw new Error("conexión perdida"); })() : 1_700_000_000_000) };
    const failed = await runCheckout(flaky, CASHIER, body);
    expect(failed).toMatchObject({ ok: false, kind: "error" });
    expect(await count("sales")).toBe(0);
    expect(await count("payment_attempts")).toBe(0);
    expect(await count("stock_movements")).toBe(0);
    expect((await db.select().from(supplies)).map((s) => [s.id, s.stockQty])).toEqual(stockBefore);

    // El diálogo conserva el carrito y reenvía exactamente el mismo cuerpo (misma clave).
    const retry = await runCheckout(flaky, CASHIER, body);
    const again = await runCheckout(flaky, CASHIER, body); // doble toque o respuesta perdida
    if (!retry.ok || !again.ok) throw new Error("el reintento debía aprobarse");
    expect(retry.replayed).toBe(false);
    expect(again.replayed).toBe(true);
    expect(again.invoiceId).toBe(retry.invoiceId);
    expect(await count("sales")).toBe(1);
    expect(await count("invoices")).toBe(1);
    expect(await count("stock_movements")).toBe(2);
  });

  it("idempotencia: misma clave con otro carrito es error de validación; clave mal formada se rechaza", async () => {
    const key = "pos-key-0000000002";
    await runCheckout(deps(), CASHIER, { lines, payment: { method: "efectivo", receivedCents: 1000 }, idempotencyKey: key });
    const other = await runCheckout(deps(), CASHIER, {
      lines: [{ productId: IDS.cono, qty: 1 }],
      payment: { method: "efectivo", receivedCents: 1000 },
      idempotencyKey: key,
    });
    expect(other).toMatchObject({ ok: false, kind: "validacion", code: "CLAVE_IDEMPOTENCIA_EN_USO" });
    const bad = await runCheckout(deps(), CASHIER, { lines, payment: { method: "efectivo", receivedCents: 1000 }, idempotencyKey: "x" });
    expect(bad).toMatchObject({ ok: false, kind: "validacion", code: "DATOS_INVALIDOS" });
    expect(await count("sales")).toBe(1);
  });
});

describe("descuento manual y permisos", () => {
  const pay = { method: "efectivo", receivedCents: 10_000 } as const;
  // 2 conos = 400; 10 % = 40; base 360; IVA 54; total 414
  const withDiscount = (manualDiscount: unknown) => ({ lines, payment: pay, manualDiscount });

  it("sin sesión: 401 y no escribe nada; rol sin permiso de venta: 403", async () => {
    const body = withDiscount({ kind: "percent", bps: 500, reason: "Cliente frecuente" });
    expect(await runCheckout(deps(), null, body)).toMatchObject({ ok: false, kind: "no_autorizado", status: 401 });
    expect(await runCheckout(deps(), { id: IDS.cashier, role: null }, body)).toMatchObject({ ok: false, kind: "no_autorizado", status: 401 });
    expect(await runCheckout(deps(), { id: IDS.cashier, role: "hacker" as never }, body)).toMatchObject({ ok: false, kind: "no_autorizado", status: 403 });
    expect(await count("sales")).toBe(0);
    expect(await count("payment_attempts")).toBe(0);
  });

  it("cajero: 10 % pasa y el servidor devuelve los totales con el descuento", async () => {
    const r = await runCheckout(deps(), CASHIER, withDiscount({ kind: "percent", bps: 1000, reason: "Cliente frecuente" }));
    expect(r).toMatchObject({
      ok: true,
      subtotalCents: 400,
      discountCents: 40,
      promoDiscountCents: 0,
      manualDiscountCents: 40,
      manualDiscountReason: "Cliente frecuente",
      taxCents: 54,
      totalCents: 414,
      changeCents: 10_000 - 414,
    });
  });

  it("cajero sobre el tope (% o monto equivalente) es rechazado sin vender", async () => {
    const pct = await runCheckout(deps(), CASHIER, withDiscount({ kind: "percent", bps: 1001, reason: "Cliente frecuente" }));
    expect(pct).toMatchObject({ ok: false, kind: "validacion", code: "DESCUENTO_EXCEDE_TOPE" });
    const amount = await runCheckout(deps(), CASHIER, withDiscount({ kind: "amount", cents: 41, reason: "Cortesía" }));
    expect(amount).toMatchObject({ ok: false, kind: "validacion", code: "DESCUENTO_EXCEDE_TOPE" });
    expect(await count("sales")).toBe(0);
    expect(await count("payment_attempts")).toBe(0);
    expect((await db.select().from(supplies).where(eq(supplies.id, IDS.helado)))[0].stockQty).toBe(120);
  });

  it("el cajero no puede saltarse el tope diciendo que es administrador: manda el rol de la BD", async () => {
    // el actor afirma 'admin' pero el usuario real (IDS.cashier) es cajero
    const r = await runCheckout(deps(), { id: IDS.cashier, role: "admin" }, withDiscount({ kind: "percent", bps: 5000, reason: "Intento" }));
    expect(r).toMatchObject({ ok: false, kind: "validacion", code: "DESCUENTO_EXCEDE_TOPE" });
    expect(await count("sales")).toBe(0);
  });

  it("administrador sin tope: 100 % deja total $0,00", async () => {
    const r = await runCheckout(deps(), ADMIN, { lines, payment: { method: "efectivo", receivedCents: 0 }, manualDiscount: { kind: "percent", bps: 10_000, reason: "Cortesía" } });
    expect(r).toMatchObject({ ok: true, totalCents: 0, taxCents: 0, discountCents: 400, manualDiscountCents: 400 });
  });

  it("motivo obligatorio y forma validada con errores tipados", async () => {
    expect(await runCheckout(deps(), CASHIER, withDiscount({ kind: "percent", bps: 500, reason: "ab" }))).toMatchObject({ ok: false, kind: "validacion", code: "DESCUENTO_MOTIVO_REQUERIDO" });
    expect(await runCheckout(deps(), CASHIER, withDiscount({ kind: "percent", bps: 500 }))).toMatchObject({ ok: false, kind: "validacion", code: "DATOS_INVALIDOS" });
    expect(await runCheckout(deps(), ADMIN, withDiscount({ kind: "percent", bps: 10_001, reason: "Cortesía" }))).toMatchObject({ ok: false, kind: "validacion", code: "DATOS_INVALIDOS" });
    expect(await runCheckout(deps(), ADMIN, withDiscount({ kind: "amount", cents: 401, reason: "Cortesía" }))).toMatchObject({ ok: false, kind: "validacion", code: "DESCUENTO_EXCEDE_BASE" });
    expect(await runCheckout(deps(), ADMIN, withDiscount({ kind: "x", reason: "Cortesía" }))).toMatchObject({ ok: false, kind: "validacion" });
    expect(await count("sales")).toBe(0);
  });

  it("idempotencia: reintento con el mismo descuento es la misma venta; otro descuento es conflicto", async () => {
    const body = { ...withDiscount({ kind: "percent", bps: 1000, reason: "Cliente frecuente" }), idempotencyKey: "pos-disc-000000001" };
    const a = await runCheckout(deps(), CASHIER, body);
    const b = await runCheckout(deps(), CASHIER, body);
    if (!a.ok || !b.ok) throw new Error("debían aprobarse");
    expect(b.replayed).toBe(true);
    expect(b.saleId).toBe(a.saleId);
    expect(b).toMatchObject({ discountCents: 40, manualDiscountCents: 40, manualDiscountReason: "Cliente frecuente", totalCents: 414 });
    const other = await runCheckout(deps(), CASHIER, { ...body, manualDiscount: { kind: "percent", bps: 500, reason: "Cliente frecuente" } });
    expect(other).toMatchObject({ ok: false, kind: "validacion", code: "CLAVE_IDEMPOTENCIA_EN_USO" });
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
