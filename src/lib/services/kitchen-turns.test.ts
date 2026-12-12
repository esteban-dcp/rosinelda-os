import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { advanceFulfillment, listPublicTurns, TURNS_MAX, TURNS_WINDOW_MS } from "./kitchen";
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
async function sell(customerId?: string) {
  const r = await createSale(deps(), {
    cashierId: IDS.cashier,
    customerId,
    lines: [{ productId: IDS.agua, qty: 1 }],
    payment: { method: "efectivo", receivedCents: 10_000 },
  });
  if (!r.ok) throw new Error("debía aprobarse");
  return r;
}
const move = (saleId: string, to: "lista" | "entregada") => advanceFulfillment(deps(), { saleId, to }, cashier);

/** Oráculo independiente: SQL crudo con las reglas escritas a mano. */
async function oracle(status: string, now: number): Promise<number[]> {
  const rows = await db.all<{ number: number }>(sql`
    SELECT i.number AS number FROM sales s JOIN invoices i ON i.sale_id = s.id
    WHERE s.status = 'completada' AND s.fulfillment_status = ${status} AND s.created_at >= ${now - 3 * 3600_000}
    ORDER BY i.number ASC`);
  return rows.map((r) => r.number).sort((a, b) => a - b);
}

describe("listPublicTurns", () => {
  it("separa preparando y listos; entregadas y anuladas no aparecen", async () => {
    const a = await sell(IDS.cliente);
    t += 1000;
    const b = await sell();
    t += 1000;
    const c = await sell();
    t += 1000;
    const d = await sell();
    await move(b.sale.id, "lista");
    await move(c.sale.id, "lista");
    await move(c.sale.id, "entregada");
    await voidInvoice(deps(), { invoiceId: d.invoice.id, reason: "Pedido duplicado", userId: IDS.admin });
    const r = await listPublicTurns(deps());
    expect(r.preparando.map((x) => x.numero)).toEqual([a.invoice.number]);
    expect(r.listos.map((x) => x.numero)).toEqual([b.invoice.number]);
    expect(r.actualizado).toBe(t);
    expect(r.preparando[0]).toEqual({ numero: a.invoice.number, etiqueta: `#${a.invoice.number}`, creado: a.sale.createdAt });
  });

  it("coincide con un oráculo SQL independiente (mezcla de estados)", async () => {
    const sales = [];
    for (let i = 0; i < 9; i++) {
      sales.push(await sell(i % 2 ? IDS.cliente : undefined));
      t += 60_000;
    }
    for (const i of [1, 3, 4]) await move(sales[i].sale.id, "lista");
    await move(sales[4].sale.id, "entregada");
    await voidInvoice(deps(), { invoiceId: sales[7].invoice.id, reason: "Error de digitación", userId: IDS.admin });
    const r = await listPublicTurns(deps());
    expect(r.preparando.map((x) => x.numero).sort((a, b) => a - b)).toEqual(await oracle("en_preparacion", t));
    expect(r.listos.map((x) => x.numero).sort((a, b) => a - b)).toEqual(await oracle("lista", t));
  });

  it("orden: preparando del más antiguo al más nuevo; listos el último en quedar listo primero", async () => {
    const a = await sell();
    t += 1000;
    const b = await sell();
    t += 1000;
    const c = await sell();
    t += 1000;
    await move(c.sale.id, "lista");
    t += 1000;
    await move(a.sale.id, "lista");
    const r = await listPublicTurns(deps());
    expect(r.preparando.map((x) => x.numero)).toEqual([b.invoice.number]);
    expect(r.listos.map((x) => x.numero)).toEqual([a.invoice.number, c.invoice.number]);
  });

  it("solo las últimas 3 h", async () => {
    const old = await sell();
    t += TURNS_WINDOW_MS - 1000;
    const recent = await sell();
    t += 2000; // old queda a 3 h + 1 s
    const r = await listPublicTurns(deps());
    expect(r.preparando.map((x) => x.numero)).toEqual([recent.invoice.number]);
    expect(old.invoice.number).not.toBe(recent.invoice.number);
  });

  it("tope de 30 por columna", async () => {
    for (let i = 0; i < TURNS_MAX + 3; i++) {
      await sell();
      t += 1000;
    }
    expect((await listPublicTurns(deps())).preparando).toHaveLength(TURNS_MAX);
  });

  it("no filtra PII: solo numero, etiqueta y creado", async () => {
    const a = await sell(IDS.cliente);
    await sell(IDS.cliente).then((b) => move(b.sale.id, "lista"));
    const r = await listPublicTurns(deps());
    const json = JSON.stringify(r);
    for (const pii of ["Cliente de prueba", "1000000001", "Cajero", "Agua", a.sale.id, a.invoice.id, a.invoice.numberLabel, IDS.cliente, IDS.cashier]) {
      expect(json).not.toContain(pii);
    }
    for (const x of [...r.preparando, ...r.listos]) expect(Object.keys(x).sort()).toEqual(["creado", "etiqueta", "numero"]);
    expect(Object.keys(r).sort()).toEqual(["actualizado", "listos", "preparando"]);
  });
});
