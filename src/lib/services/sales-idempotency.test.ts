import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { counters, supplies } from "@/lib/db/schema";
import { DomainError } from "@/lib/domain/errors";
import { createSale, StockInsuficienteError, type CreateSaleResult } from "./sales";
import { createTestDb, IDS, resetFixtures } from "./test-fixtures";

let db: Db;
let cleanup: () => void;

beforeAll(async () => {
  const t = await createTestDb();
  db = t.db;
  cleanup = t.cleanup;
});
afterAll(() => cleanup());
beforeEach(() => resetFixtures(db));

const deps = () => ({ db, now: () => 1_700_000_000_000 });
const cash = (receivedCents: number) => ({ method: "efectivo" as const, receivedCents });
const cono = (qty = 1) => [{ productId: IDS.cono, qty }];
const K1 = "11111111-1111-4111-8111-111111111111";
const K2 = "22222222-2222-4222-8222-222222222222";

async function n(table: string) {
  return Number((await db.all<{ n: number }>(sql.raw(`SELECT COUNT(*) AS n FROM ${table}`)))[0].n);
}
async function stock(id: string) {
  const [s] = await db.select().from(supplies).where(eq(supplies.id, id));
  return s.stockQty;
}
async function counter() {
  const [c] = await db.select().from(counters).where(eq(counters.name, "invoice"));
  return c.value;
}
async function errorOf(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    return e as DomainError;
  }
  throw new Error("se esperaba un error");
}
function okOf(r: CreateSaleResult) {
  if (!r.ok) throw new Error("debía aprobarse");
  return r;
}

describe("createSale: idempotencia", () => {
  it("reintento secuencial: misma venta y factura, sin duplicar movimientos ni avanzar el secuencial", async () => {
    const input = { cashierId: IDS.cashier, lines: cono(2), payment: cash(1000), idempotencyKey: K1 };
    const a = okOf(await createSale(deps(), input));
    expect(a.replayed).toBeFalsy();
    const before = { sales: await n("sales"), mov: await n("stock_movements"), att: await n("payment_attempts") };

    const b = okOf(await createSale(deps(), input));
    expect(b.replayed).toBe(true);
    expect(b.sale).toEqual(a.sale);
    expect(b.invoice).toEqual(a.invoice);
    expect(b.items).toEqual(a.items);
    expect(b.totals).toEqual(a.totals);
    expect(b.changeCents).toBe(a.changeCents);

    expect(await n("sales")).toBe(before.sales);
    expect(await n("stock_movements")).toBe(before.mov);
    expect(await n("payment_attempts")).toBe(before.att);
    expect(await n("invoices")).toBe(1);
    expect(await counter()).toBe(1);
    expect(await stock(IDS.helado)).toBe(900);
    expect(await stock(IDS.conoU)).toBe(8);
  });

  it("el reintento no depende del orden de las líneas ni de líneas repetidas", async () => {
    const a = okOf(
      await createSale(deps(), {
        cashierId: IDS.cashier,
        lines: [
          { productId: IDS.cono, qty: 1 },
          { productId: IDS.copa, qty: 1 },
        ],
        payment: cash(2000),
        idempotencyKey: K1,
      }),
    );
    const b = okOf(
      await createSale(deps(), {
        cashierId: IDS.cashier,
        lines: [
          { productId: IDS.copa, qty: 1 },
          { productId: IDS.cono, qty: 1 },
        ],
        payment: cash(2000),
        idempotencyKey: K1,
      }),
    );
    expect(b.replayed).toBe(true);
    expect(b.sale.id).toBe(a.sale.id);
  });

  it("10 llamadas concurrentes con la misma clave: 1 venta, 1 factura, stock descontado una vez", async () => {
    const input = { cashierId: IDS.cashier, lines: cono(2), payment: cash(1000), idempotencyKey: K1 };
    const results = await Promise.all(Array.from({ length: 10 }, () => createSale(deps(), input)));
    const oks = results.map(okOf);
    expect(new Set(oks.map((r) => r.sale.id)).size).toBe(1);
    expect(new Set(oks.map((r) => r.invoice.id)).size).toBe(1);
    expect(oks.filter((r) => !r.replayed)).toHaveLength(1);
    expect(oks.filter((r) => r.replayed)).toHaveLength(9);
    expect(await n("sales")).toBe(1);
    expect(await n("invoices")).toBe(1);
    expect(await n("stock_movements")).toBe(2);
    expect(await counter()).toBe(1);
    expect(await stock(IDS.helado)).toBe(900);
    expect(await stock(IDS.conoU)).toBe(8);
  });

  it("misma clave con carrito, método, cajero o cliente distinto: CLAVE_IDEMPOTENCIA_EN_USO sin escribir", async () => {
    await createSale(deps(), { cashierId: IDS.cashier, lines: cono(1), payment: cash(1000), idempotencyKey: K1 });
    const base = { cashierId: IDS.cashier, lines: cono(1), payment: cash(1000), idempotencyKey: K1 };
    const variants = [
      { ...base, lines: cono(2) },
      { ...base, lines: [{ productId: IDS.copa, qty: 1 }] },
      { ...base, payment: { method: "tarjeta" as const, last4: "4242" } },
      { ...base, cashierId: IDS.admin },
      { ...base, customerId: IDS.cliente },
    ];
    for (const v of variants) {
      expect((await errorOf(createSale(deps(), v))).code).toBe("CLAVE_IDEMPOTENCIA_EN_USO");
    }
    expect(await n("sales")).toBe(1);
    expect(await stock(IDS.helado)).toBe(950);
    expect(await counter()).toBe(1);
  });

  it("pago rechazado no consume la clave: reintento con otro método tiene éxito", async () => {
    const lines = cono(1);
    const r = await createSale(deps(), {
      cashierId: IDS.cashier,
      lines,
      payment: { method: "tarjeta", last4: "0000" },
      idempotencyKey: K1,
    });
    expect(r.ok).toBe(false);
    expect(await n("sales")).toBe(0);
    const ok = okOf(await createSale(deps(), { cashierId: IDS.cashier, lines, payment: cash(1000), idempotencyKey: K1 }));
    expect(ok.replayed).toBeFalsy();
    expect(await n("sales")).toBe(1);
  });

  it("efectivo insuficiente no consume la clave", async () => {
    const lines = cono(1);
    const e = await errorOf(createSale(deps(), { cashierId: IDS.cashier, lines, payment: cash(10), idempotencyKey: K1 }));
    expect(e.code).toBe("EFECTIVO_INSUFICIENTE");
    okOf(await createSale(deps(), { cashierId: IDS.cashier, lines, payment: cash(1000), idempotencyKey: K1 }));
    expect(await n("sales")).toBe(1);
  });

  it("falta de stock no consume la clave: tras reponer, el mismo reintento vende", async () => {
    await resetFixtures(db, { helado: 10 });
    const input = { cashierId: IDS.cashier, lines: cono(1), payment: cash(1000), idempotencyKey: K1 };
    await expect(createSale(deps(), input)).rejects.toBeInstanceOf(StockInsuficienteError);
    expect(await n("sales")).toBe(0);
    await db.update(supplies).set({ stockQty: 500 }).where(eq(supplies.id, IDS.helado));
    const ok = okOf(await createSale(deps(), input));
    expect(ok.replayed).toBeFalsy();
    expect(await stock(IDS.helado)).toBe(450);
    expect(await counter()).toBe(1);
  });

  it("sin clave nada cambia: dos ventas idénticas son dos ventas", async () => {
    const input = { cashierId: IDS.cashier, lines: cono(1), payment: cash(1000) };
    const a = okOf(await createSale(deps(), input));
    const b = okOf(await createSale(deps(), input));
    expect(a.sale.id).not.toBe(b.sale.id);
    expect(a.replayed).toBeFalsy();
    expect(b.replayed).toBeFalsy();
    expect(await n("sales")).toBe(2);
    expect(await counter()).toBe(2);
  });

  it("claves distintas: ventas distintas", async () => {
    const mk = (idempotencyKey: string) =>
      createSale(deps(), { cashierId: IDS.cashier, lines: cono(1), payment: cash(1000), idempotencyKey });
    const a = okOf(await mk(K1));
    const b = okOf(await mk(K2));
    expect(a.sale.id).not.toBe(b.sale.id);
    expect(b.replayed).toBeFalsy();
    expect(await n("sales")).toBe(2);
    expect(await stock(IDS.helado)).toBe(900);
  });

  it("rechaza claves con formato inválido sin tocar la BD", async () => {
    for (const idempotencyKey of ["corta", "x".repeat(65), "tiene espacios y símbolos!!", ""]) {
      const e = await errorOf(
        createSale(deps(), { cashierId: IDS.cashier, lines: cono(1), payment: cash(1000), idempotencyKey }),
      );
      expect(e.code).toBe("CLAVE_IDEMPOTENCIA_INVALIDA");
    }
    expect(await n("sales")).toBe(0);
  });

  it("la restricción UNIQUE impide dos ventas con la misma clave aunque se salte la lógica", async () => {
    okOf(await createSale(deps(), { cashierId: IDS.cashier, lines: cono(1), payment: cash(1000), idempotencyKey: K1 }));
    await expect(
      db.run(
        sql`INSERT INTO sales (id, cashier_id, customer_id, subtotal_cents, tax_cents, total_cents, iva_bps, idempotency_key)
            VALUES ('dup', ${IDS.cashier}, ${IDS.consumidorFinal}, 1, 0, 1, 1500, ${K1})`,
      ),
    ).rejects.toThrow();
  });
});
