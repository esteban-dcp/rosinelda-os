import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { formatIntegrityReport, runIntegrityChecks } from "./integrity";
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

const deps = () => ({ db, now: () => (t += 1000) });
const run = (q: string) => db.run(sql.raw(q));

async function sell(productId: string, qty: number, manualDiscount?: { kind: "percent"; bps: number; reason: string }) {
  const r = await createSale(deps(), {
    cashierId: IDS.admin,
    lines: [{ productId, qty }],
    payment: { method: "efectivo", receivedCents: 100_000 },
    ...(manualDiscount ? { manualDiscount } : {}),
  });
  if (!r.ok) throw new Error("debía aprobarse");
  return r;
}

/** Fixture sano: 3 ventas (una con descuento manual), una anulada, un ingreso y un ajuste. */
beforeEach(async () => {
  await resetFixtures(db, { helado: 5000, cono: 100 });
  t = 1_700_000_000_000;
  // resetFixtures fija el stock sin ledger: se registra como ingreso inicial para cumplir stock = Σ movimientos.
  await run(
    `INSERT INTO stock_movements (id, supply_id, type, qty, user_id, note, created_at) VALUES ('mv-i1', '${IDS.helado}', 'ingreso', 5000, '${IDS.admin}', 'Stock inicial', ${t - 10}), ('mv-i2', '${IDS.conoU}', 'ingreso', 100, '${IDS.admin}', 'Stock inicial', ${t - 10})`,
  );
  await sell(IDS.cono, 2);
  await sell(IDS.copa, 1, { kind: "percent", bps: 1000, reason: "Cliente frecuente" });
  const v = await sell(IDS.cono, 1);
  await voidInvoice(deps(), { invoiceId: v.invoice.id, userId: IDS.admin, reason: "Error de digitación" });
  await run(`UPDATE supplies SET stock_qty = stock_qty + 300 WHERE id = '${IDS.helado}'`);
  await run(
    `INSERT INTO stock_movements (id, supply_id, type, qty, user_id, note, created_at) VALUES ('mv-ing', '${IDS.helado}', 'ingreso', 300, '${IDS.admin}', 'Compra', ${t + 1})`,
  );
});

const failing = async () => (await runIntegrityChecks({ db })).checks.filter((c) => !c.ok).map((c) => c.id);

describe("runIntegrityChecks", () => {
  it("BD sana: todas las reglas pasan y cuentan lo revisado", async () => {
    const report = await runIntegrityChecks({ db });
    expect(report.ok).toBe(true);
    expect(report.checks.every((c) => c.ok && c.violations === 0 && c.samples.length === 0)).toBe(true);
    const by = Object.fromEntries(report.checks.map((c) => [c.id, c.checked]));
    expect(by["stock-ledger"]).toBe(2);
    expect(by["sale-totals"]).toBe(2); // solo completadas
    expect(by["payments"]).toBe(3);
    expect(by["sale-invoice"]).toBe(6);
    const text = formatIntegrityReport(report);
    expect(text).toContain("✔");
    expect(text).not.toContain("✘");
    expect(text).toContain("Integridad OK");
  });

  it("BD vacía: sana", async () => {
    await resetFixtures(db, { helado: 0, cono: 0 });
    expect((await runIntegrityChecks({ db })).ok).toBe(true);
  });

  it("detecta stock distinto del ledger", async () => {
    await run(`UPDATE supplies SET stock_qty = stock_qty + 7 WHERE id = '${IDS.conoU}'`);
    expect(await failing()).toEqual(["stock-ledger"]);
    const c = (await runIntegrityChecks({ db })).checks.find((x) => x.id === "stock-ledger")!;
    expect(c.violations).toBe(1);
    expect(c.samples[0]).toContain("Cono de galleta");
    expect(formatIntegrityReport({ ok: false, checks: [c] })).toContain("✘");
  });

  it("detecta stock negativo (aun saltando el CHECK) y ledger negativo", async () => {
    await run("PRAGMA ignore_check_constraints = ON");
    try {
      await run(`UPDATE supplies SET stock_qty = -3 WHERE id = '${IDS.conoU}'`);
    } finally {
      await run("PRAGMA ignore_check_constraints = OFF");
    }
    expect(await failing()).toEqual(["stock-ledger", "stock-nonneg"]);
  });

  it("detecta total de venta alterado", async () => {
    await run(`UPDATE sales SET total_cents = total_cents + 1 WHERE status = 'completada' AND subtotal_cents = 400`);
    const f = await failing();
    expect(f).toContain("sale-totals");
    expect(f).toContain("payments"); // el pago ya no cubre... (pagado 460 < 461)
  });

  it("detecta suma de ítems distinta del subtotal − descuento", async () => {
    await run(`UPDATE sale_items SET line_total_cents = line_total_cents + 5 WHERE name = 'Cono' AND qty = 2`);
    expect(await failing()).toEqual(["sale-items"]);
  });

  it("detecta descuentos de ítems distintos del descuento de la venta", async () => {
    await run(`UPDATE sale_items SET discount_cents = discount_cents + 1 WHERE name = 'Copa'`);
    expect(await failing()).toEqual(["sale-discounts"]);
  });

  it("detecta hueco en la numeración de facturas", async () => {
    await run(`UPDATE invoices SET number = 5, number_label = '001-001-000000005' WHERE number = 3`);
    const report = await runIntegrityChecks({ db });
    const c = report.checks.find((x) => x.id === "invoice-sequence")!;
    expect(c.ok).toBe(false);
    expect(c.samples.join("\n")).toMatch(/n\.º 5 en la posición 3/);
    expect(c.samples.join("\n")).toMatch(/contador/);
  });

  it("detecta etiqueta de factura que no corresponde al número", async () => {
    await run(`UPDATE invoices SET number_label = '001-001-000000099' WHERE number = 1`);
    expect(await failing()).toEqual(["invoice-sequence"]);
  });

  it("detecta anulación sin reposición completa", async () => {
    await run(`UPDATE stock_movements SET qty = qty - 1 WHERE type = 'anulacion' AND supply_id = '${IDS.conoU}'`);
    const f = await failing();
    expect(f).toContain("void-restock");
    expect(f).toContain("stock-ledger" ); // el stock almacenado ya no coincide con el ledger
  });

  it("detecta venta completada con movimiento de anulación y estado incoherente con la factura", async () => {
    await run(`UPDATE invoices SET status = 'anulada' WHERE number = 1`);
    expect(await failing()).toEqual(["void-restock"]);
  });

  it("detecta venta con dos pagos aprobados o sin pago aprobado", async () => {
    await run(
      `INSERT INTO payment_attempts (id, sale_id, cashier_id, method, status, amount_cents, created_at) SELECT 'extra', sale_id, cashier_id, method, status, amount_cents, created_at FROM payment_attempts WHERE status = 'aprobado' LIMIT 1`,
    );
    expect(await failing()).toEqual(["payments"]);
    await run("DELETE FROM payment_attempts WHERE id = 'extra'");
    await run("UPDATE payment_attempts SET status = 'rechazado' WHERE rowid = (SELECT MIN(rowid) FROM payment_attempts)");
    expect(await failing()).toEqual(["payments"]);
  });

  it("detecta pago insuficiente", async () => {
    await run("UPDATE payment_attempts SET amount_cents = amount_cents - 1 WHERE rowid = (SELECT MIN(rowid) FROM payment_attempts)");
    expect(await failing()).toEqual(["payments"]);
  });

  it("detecta venta sin factura y factura sin venta", async () => {
    await run("DELETE FROM invoices WHERE number = 3"); // última: no deja hueco intermedio
    const f = await failing();
    expect(f).toContain("sale-invoice");
    await resetFixtures(db);
    await run("PRAGMA foreign_keys = OFF");
    try {
      await run(
        `INSERT INTO invoices (id, sale_id, number, number_label, customer_id, status) VALUES ('i-x', 'no-existe', 1, '001-001-000000001', '${IDS.cliente}', 'emitida')`,
      );
    } finally {
      await run("PRAGMA foreign_keys = ON");
    }
    const c = (await runIntegrityChecks({ db })).checks.find((x) => x.id === "sale-invoice")!;
    expect(c.ok).toBe(false);
    expect(c.samples[0]).toContain("sin venta");
  });

  it("limita las muestras pero cuenta todas las violaciones", async () => {
    await run("UPDATE sale_items SET discount_cents = discount_cents + 1");
    await run(`UPDATE sale_items SET line_total_cents = line_total_cents + 1`);
    const c = (await runIntegrityChecks({ db })).checks.find((x) => x.id === "sale-discounts")!;
    expect(c.violations).toBe(2);
    expect(c.samples.length).toBeLessThanOrEqual(5);
  });
});
