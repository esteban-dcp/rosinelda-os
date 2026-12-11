/** Regla de integridad de fidelidad: BD sana (incluido el caso de anulación sin clawback) y corrompida a propósito. */
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { products } from "@/lib/db/schema";
import { runIntegrityChecks } from "./integrity";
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

/** 10 compras de agua + un canje sobre un sabor sin receta (300) = 11 ventas, 1 canje activo. */
beforeEach(async () => {
  await resetFixtures(db, { helado: 0, cono: 0 });
  t = 1_700_000_000_000;
  await db.insert(products).values({ id: "p-bola", categoryId: IDS.catHelados, name: "Bola", priceCents: 300 });
  const sell = async (lines: { productId: string; qty: number }[], extra = {}) => {
    const r = await createSale(deps(), { cashierId: IDS.cashier, customerId: IDS.cliente, lines, payment: { method: "efectivo", receivedCents: 10_000 }, ...extra });
    if (!r.ok) throw new Error("debía aprobarse");
    return r;
  };
  for (let i = 0; i < 10; i++) await sell([{ productId: IDS.agua, qty: 1 }]);
  await sell([{ productId: "p-bola", qty: 1 }], { loyaltyRedemption: { productId: "p-bola" } });
});

const rule = async () => (await runIntegrityChecks({ db })).checks.find((c) => c.id === "loyalty-redemptions")!;
const failing = async () => (await runIntegrityChecks({ db })).checks.filter((c) => !c.ok).map((c) => c.id);

describe("regla loyalty-redemptions", () => {
  it("BD sana: pasa y cuenta los canjes revisados", async () => {
    const c = await rule();
    expect(c).toMatchObject({ ok: true, checked: 1, violations: 0 });
    expect(await failing()).toEqual([]);
  });

  it("sana tras anular una compra anterior ya canjeada (sin clawback): no es corrupción", async () => {
    const [first] = (await db.all<{ id: string }>(sql`SELECT id FROM invoices ORDER BY number LIMIT 1`));
    await voidInvoice(deps(), { invoiceId: first.id, userId: IDS.admin, reason: "Error de digitación" });
    expect((await rule()).ok).toBe(true);
  });

  it("sana tras anular la venta del canje (canje inactivo)", async () => {
    const [last] = await db.all<{ id: string }>(sql`SELECT id FROM invoices ORDER BY number DESC LIMIT 1`);
    await voidInvoice(deps(), { invoiceId: last.id, userId: IDS.admin, reason: "Canje equivocado" });
    expect((await rule()).ok).toBe(true);
  });

  it("(a) detecta un canje cuya venta es de otro cliente o no existe", async () => {
    await run(`UPDATE loyalty_redemptions SET customer_id = '${IDS.consumidorFinal}'`);
    const c = await rule();
    expect(c.ok).toBe(false);
    expect(c.samples.join("\n")).toMatch(/no existe o es de otro cliente/);
    await run(`UPDATE loyalty_redemptions SET customer_id = '${IDS.cliente}'`);
    expect((await rule()).ok).toBe(true);

    await run("PRAGMA foreign_keys = OFF");
    try {
      await run(`UPDATE loyalty_redemptions SET sale_id = 'no-existe'`);
    } finally {
      await run("PRAGMA foreign_keys = ON");
    }
    expect((await rule()).samples.join("\n")).toMatch(/no existe o es de otro cliente/);
  });

  it("(b) detecta descuento mayor al tope o mayor al de su línea", async () => {
    await run(`UPDATE loyalty_redemptions SET discount_cents = 500`); // tope por defecto 450
    expect((await rule()).samples.join("\n")).toMatch(/descuento 500 > tope 450/);
    await run(`UPDATE loyalty_redemptions SET discount_cents = 301`); // la línea descontó 300
    const c = await rule();
    expect(c.ok).toBe(false);
    expect(c.samples.join("\n")).toMatch(/descuento 301.*\(300\)/);
    await run(`UPDATE loyalty_redemptions SET discount_cents = 300`);
    expect((await rule()).ok).toBe(true);
    // con un tope vigente menor al ya canjeado también avisa (informativo)
    await run(`INSERT INTO settings (key, value) VALUES ('loyalty_reward_cap_cents', '100')`);
    expect((await rule()).ok).toBe(false);
  });

  it("(c) detecta más canjes activos que premios ganados", async () => {
    // segundo canje (de $0, sin violar (b)) sobre otra venta del mismo cliente: 2 activos, 1 ganado
    await run(
      `INSERT INTO loyalty_redemptions (id, customer_id, sale_id, product_id, discount_cents, created_at)
       SELECT 'extra', customer_id, id, '${IDS.agua}', 0, created_at FROM sales WHERE id NOT IN (SELECT sale_id FROM loyalty_redemptions) LIMIT 1`,
    );
    const c = await rule();
    expect(c.ok).toBe(false);
    expect(c.samples.join("\n")).toMatch(/2 canjes activos, solo 1 premios posibles/);
    // con N = 5 (setting vigente) ya había 2 premios ganados: deja de ser violación
    await run(`INSERT INTO settings (key, value) VALUES ('loyalty_every', '5')`);
    expect((await rule()).ok).toBe(true);
  });
});
