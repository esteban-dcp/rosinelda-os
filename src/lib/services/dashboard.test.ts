import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { supplies } from "@/lib/db/schema";
import {
  dayRangeGuayaquil,
  getDashboard,
  presetRange,
  type DateRange,
} from "./dashboard";
import { createSale, voidInvoice, type CreateSaleInput } from "./sales";
import { createTestDb, IDS, resetFixtures } from "./test-fixtures";

let db: Db;
let cleanup: () => void;
beforeAll(async () => {
  const t = await createTestDb();
  db = t.db;
  cleanup = t.cleanup;
});
afterAll(() => cleanup());

// Hora local de Guayaquil (UTC-5) -> epoch ms
const at = (local: string) => Date.parse(`${local}-05:00`);
const D10 = "2026-03-10";
const D11 = "2026-03-11";

async function sell(when: string, input: Omit<CreateSaleInput, "cashierId">) {
  const r = await createSale({ db, now: () => at(when) }, { cashierId: IDS.cashier, ...input });
  if (!r.ok) throw new Error("debía aprobarse");
  return r;
}
const cash = (receivedCents: number) => ({ method: "efectivo" as const, receivedCents });

let voidedInvoiceId: string;

beforeEach(async () => {
  await resetFixtures(db);
  // Cálculo manual (IVA 15 %, redondeo half-up por venta):
  // s1 10-mar 23:59  2 conos (400)          IVA 60  total 460  efectivo
  await sell(`${D10}T23:59:00`, { lines: [{ productId: IDS.cono, qty: 2 }], payment: cash(500) });
  // s2 11-mar 00:00  1 copa (350)           IVA 53  total 403  tarjeta
  await sell(`${D11}T00:00:00`, { lines: [{ productId: IDS.copa, qty: 1 }], payment: { method: "tarjeta", last4: "1234" } });
  // s3 11-mar 10:30  1 copa + 1 agua (450)  IVA 68  total 518  transferencia
  await sell(`${D11}T10:30:00`, {
    lines: [{ productId: IDS.copa, qty: 1 }, { productId: IDS.agua, qty: 1 }],
    payment: { method: "transferencia", reference: "TRF-0001", confirmed: true },
  });
  // s4 11-mar 10:45  1 cono (200)           IVA 30  total 230  efectivo -> ANULADA
  const s4 = await sell(`${D11}T10:45:00`, { lines: [{ productId: IDS.cono, qty: 1 }], payment: cash(300) });
  voidedInvoiceId = s4.invoice.id;
  await voidInvoice(
    { db, now: () => at(`${D11}T11:00:00`) },
    { invoiceId: voidedInvoiceId, reason: "Error de digitación", userId: IDS.admin },
  );
});

describe("rangos en Guayaquil", () => {
  it("dayRangeGuayaquil: [inicio, fin) de 24 h", () => {
    const r = dayRangeGuayaquil(D11);
    expect(r.from).toBe(Date.parse("2026-03-11T05:00:00.000Z"));
    expect(r.to - r.from).toBe(86_400_000);
    expect(dayRangeGuayaquil(at(`${D11}T23:59:59`))).toEqual(r);
    expect(dayRangeGuayaquil(at(`${D11}T00:00:00`))).toEqual(r);
    expect(dayRangeGuayaquil(at(`${D10}T23:59:59`)).to).toBe(r.from);
  });

  it("presets Hoy / Ayer / 7 días / Este mes", () => {
    const now = at(`${D11}T15:00:00`);
    expect(presetRange("hoy", now)).toEqual(dayRangeGuayaquil(D11));
    expect(presetRange("ayer", now)).toEqual(dayRangeGuayaquil(D10));
    expect(presetRange("7dias", now)).toEqual({
      from: dayRangeGuayaquil("2026-03-05").from,
      to: dayRangeGuayaquil(D11).to,
    });
    expect(presetRange("mes", now)).toEqual({
      from: dayRangeGuayaquil("2026-03-01").from,
      to: dayRangeGuayaquil(D11).to,
    });
    // 00:30 local del 1 de abril ya es abril (aunque en UTC sea 05:30 del mismo día)
    expect(presetRange("mes", at("2026-04-01T00:30:00")).from).toBe(dayRangeGuayaquil("2026-04-01").from);
  });
});

describe("getDashboard", () => {
  it("Hoy (11-mar): totales = suma manual de ventas completadas; la anulada va aparte", async () => {
    const d = await getDashboard({ db }, dayRangeGuayaquil(D11));
    // s2 + s3 = 350+450 subtotal; 53+68 IVA; 403+518 total
    expect(d.sales).toEqual({
      count: 2,
      subtotalCents: 800,
      discountCents: 0,
      taxCents: 121,
      totalCents: 921,
      avgTicketCents: 461, // 460,5 -> 461
    });
    expect(d.sales.subtotalCents - d.sales.discountCents + d.sales.taxCents).toBe(d.sales.totalCents);
    expect(d.voided).toEqual({ count: 1, totalCents: 230 });
  });

  it("Ayer (10-mar): solo la venta de 23:59", async () => {
    const d = await getDashboard({ db }, dayRangeGuayaquil(D10));
    expect(d.sales).toMatchObject({ count: 1, subtotalCents: 400, taxCents: 60, totalCents: 460, avgTicketCents: 460 });
    expect(d.voided).toEqual({ count: 0, totalCents: 0 });
  });

  it("Rango de varios días suma ambos días y las formas de pago cuadran", async () => {
    const range: DateRange = presetRange("7dias", at(`${D11}T15:00:00`));
    const d = await getDashboard({ db }, range);
    expect(d.sales.count).toBe(3);
    expect(d.sales.totalCents).toBe(460 + 403 + 518);
    const byMethod = Object.fromEntries(d.byPayment.map((p) => [p.method, p.totalCents]));
    expect(byMethod).toEqual({ efectivo: 460, tarjeta: 403, transferencia: 518 }); // el efectivo anulado (230) no cuenta
    expect(d.byPayment.reduce((a, p) => a + p.totalCents, 0)).toBe(d.sales.totalCents);
    expect(d.consistent).toBe(true);
  });

  it("top productos: por cantidad, sin anuladas, con ingresos", async () => {
    const d = await getDashboard({ db }, presetRange("7dias", at(`${D11}T15:00:00`)));
    // cono 2 (la unidad anulada no cuenta), copa 2, agua 1. Empate cono/copa: más ingresos primero (copa 700 > cono 400)
    expect(d.topProducts.map((p) => [p.name, p.qty, p.revenueCents])).toEqual([
      ["Copa", 2, 700],
      ["Cono", 2, 400],
      ["Agua", 1, 100],
    ]);
    const hoy = await getDashboard({ db }, dayRangeGuayaquil(D11));
    expect(hoy.topProducts.map((p) => [p.name, p.qty])).toEqual([["Copa", 2], ["Agua", 1]]);
  });

  it("ventas por hora: 24 buckets y borde de medianoche (23:59 vs 00:00 locales)", async () => {
    const both = await getDashboard({ db }, presetRange("7dias", at(`${D11}T15:00:00`)));
    expect(both.byHour).toHaveLength(24);
    const h = (n: number) => both.byHour[n];
    expect(h(23)).toEqual({ hour: 23, count: 1, totalCents: 460 });
    expect(h(0)).toEqual({ hour: 0, count: 1, totalCents: 403 });
    expect(h(10)).toEqual({ hour: 10, count: 1, totalCents: 518 }); // la anulada de las 10:45 no cuenta
    expect(both.byHour.reduce((a, x) => a + x.totalCents, 0)).toBe(both.sales.totalCents);
    expect(both.byHour.reduce((a, x) => a + x.count, 0)).toBe(both.sales.count);
    // cada día por separado: 23:59 solo en el 10, 00:00 solo en el 11
    const d10 = await getDashboard({ db }, dayRangeGuayaquil(D10));
    expect(d10.byHour[23].count).toBe(1);
    expect(d10.byHour[0].count).toBe(0);
    const d11 = await getDashboard({ db }, dayRangeGuayaquil(D11));
    expect(d11.byHour[0].count).toBe(1);
    expect(d11.byHour[23].count).toBe(0);
  });

  it("últimas ventas: más recientes primero, sin anuladas, con forma de pago", async () => {
    const d = await getDashboard({ db }, presetRange("7dias", at(`${D11}T15:00:00`)));
    expect(d.recentSales.map((r) => [r.totalCents, r.method])).toEqual([
      [518, "transferencia"],
      [403, "tarjeta"],
      [460, "efectivo"],
    ]);
    expect(d.recentSales.every((r) => r.invoiceId !== voidedInvoiceId)).toBe(true);
    expect(d.recentSales[0].numberLabel).toMatch(/^\d{3}-\d{3}-\d{9}$/);
  });

  it("periodo sin ventas: todo en cero y consistente", async () => {
    const d = await getDashboard({ db }, dayRangeGuayaquil("2026-01-01"));
    expect(d.sales).toMatchObject({ count: 0, totalCents: 0, avgTicketCents: 0 });
    expect(d.topProducts).toEqual([]);
    expect(d.recentSales).toEqual([]);
    expect(d.byPayment.every((p) => p.totalCents === 0)).toBe(true);
    expect(d.consistent).toBe(true);
  });

  it("detecta inconsistencias: un pago aprobado extra rompe el flag", async () => {
    const { paymentAttempts } = await import("@/lib/db/schema");
    const [a] = await db.select().from(paymentAttempts).limit(1);
    await db.insert(paymentAttempts).values({
      saleId: a.saleId, cashierId: IDS.cashier, method: "efectivo", status: "aprobado", amountCents: 10,
    });
    const d = await getDashboard({ db }, presetRange("7dias", at(`${D11}T15:00:00`)));
    expect(d.consistent).toBe(false);
  });

  it("insumos con stock bajo: agotados primero, luego por proporción; limitado a 10", async () => {
    // tras las ventas: helado 1000-100-100-100-50 ... se fija a mano para controlar el caso
    await db.update(supplies).set({ stockQty: 80, minQty: 100 }).where(eq(supplies.id, IDS.helado)); // bajo (80 %)
    await db.update(supplies).set({ stockQty: 0, minQty: 5 }).where(eq(supplies.id, IDS.conoU)); // agotado
    let d = await getDashboard({ db }, dayRangeGuayaquil(D11));
    expect(d.lowStock.map((s) => [s.name, s.outOfStock])).toEqual([
      ["Cono de galleta", true],
      ["Helado base", false],
    ]);
    // en el umbral exacto cuenta; sin mínimo configurado y con stock no cuenta
    await db.update(supplies).set({ stockQty: 100, minQty: 100 }).where(eq(supplies.id, IDS.helado));
    await db.update(supplies).set({ stockQty: 7, minQty: 0 }).where(eq(supplies.id, IDS.conoU));
    d = await getDashboard({ db }, dayRangeGuayaquil(D11));
    expect(d.lowStock.map((s) => s.name)).toEqual(["Helado base"]);
    // límite de 10
    await db.insert(supplies).values(
      Array.from({ length: 12 }, (_, i) => ({ name: `Insumo ${i}`, unit: "u" as const, stockQty: 0, minQty: 1 })),
    );
    d = await getDashboard({ db }, dayRangeGuayaquil(D11));
    expect(d.lowStock).toHaveLength(10);
  });
});
