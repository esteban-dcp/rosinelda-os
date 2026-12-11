/** Descuento manual del pedido en createSale/voidInvoice: totales al centavo, tope por rol, idempotencia y consistencia. */
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { counters, paymentAttempts, promotions, saleItems, sales, settings, supplies } from "@/lib/db/schema";
import type { ManualDiscountInput } from "@/lib/domain/discount";
import { DomainError } from "@/lib/domain/errors";
import { getDashboard } from "./dashboard";
import { getInvoiceDetail } from "./invoices";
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
beforeEach(() => resetFixtures(db));

const NOW = 1_700_000_000_000;
const deps = () => ({ db, now: () => NOW });
const cash = (receivedCents: number) => ({ method: "efectivo" as const, receivedCents });
const pct = (bps: number, reason = "Cliente frecuente"): ManualDiscountInput => ({ kind: "percent", bps, reason });
const amt = (cents: number, reason = "Cortesía"): ManualDiscountInput => ({ kind: "amount", cents, reason });
// 2 conos (400) + 1 agua (100) = subtotal 500
const LINES = [{ productId: IDS.cono, qty: 2 }, { productId: IDS.agua, qty: 1 }];

function sell(over: Partial<CreateSaleInput> = {}, cashierId: string = IDS.cashier) {
  return createSale(deps(), { cashierId, lines: LINES, payment: cash(10_000), ...over });
}
async function ok(p: ReturnType<typeof sell>) {
  const r = await p;
  if (!r.ok) throw new Error("debía aprobarse");
  return r;
}
async function codeOf(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    if (e instanceof DomainError) return e.code;
    throw e;
  }
  return undefined;
}
const count = async (t: string) => Number((await db.all<{ n: number }>(sql.raw(`SELECT COUNT(*) AS n FROM ${t}`)))[0].n);
const stock = async (id: string) => (await db.select().from(supplies).where(eq(supplies.id, id)))[0].stockQty;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe("createSale con descuento manual", () => {
  it("cajero 10 %: totales al centavo, prorrateo, pago y columnas guardadas", async () => {
    // subtotal 500; 10 % = 50; base 450; IVA 15 % = 67,5 -> 68; total 518; vuelto con 600 = 82
    const r = await ok(sell({ manualDiscount: pct(1000), payment: cash(600) }));
    expect(r.totals).toMatchObject({ subtotalCents: 500, promoDiscountCents: 0, manualDiscountCents: 50, discountCents: 50, baseCents: 450, taxCents: 68, totalCents: 518 });
    expect(r.changeCents).toBe(82);
    expect(r.sale).toMatchObject({
      subtotalCents: 500,
      discountCents: 50,
      taxCents: 68,
      totalCents: 518,
      manualDiscountCents: 50,
      manualDiscountBps: 1000,
      manualDiscountReason: "Cliente frecuente",
      manualDiscountBy: IDS.cashier,
    });
    // pesos 400/100 -> 40 y 10
    expect(r.items.map((i) => [i.name, i.discountCents, i.lineTotalCents])).toEqual(
      expect.arrayContaining([["Cono", 40, 360], ["Agua", 10, 90]]),
    );
    // sale_items.discount + ... cuadran con sales.discount y la base
    expect(sum(r.items.map((i) => i.discountCents))).toBe(r.sale.discountCents);
    expect(sum(r.items.map((i) => i.lineTotalCents))).toBe(r.sale.subtotalCents - r.sale.discountCents);
    const [att] = await db.select().from(paymentAttempts);
    expect(att).toMatchObject({ amountCents: 518, status: "aprobado", cashReceivedCents: 600, changeCents: 82 });
  });

  it("sin descuento manual queda en 0 / null (comportamiento previo)", async () => {
    const r = await ok(sell());
    expect(r.sale).toMatchObject({ manualDiscountCents: 0, manualDiscountBps: null, manualDiscountReason: null, manualDiscountBy: null, discountCents: 0, totalCents: 575 });
  });

  it("monto fijo del cajero dentro del tope equivalente (50 de 500 = 10 %)", async () => {
    const r = await ok(sell({ manualDiscount: amt(50) }));
    expect(r.sale).toMatchObject({ manualDiscountCents: 50, manualDiscountBps: null, totalCents: 518 });
  });

  it("promoción + descuento manual: promo por línea primero, manual sobre lo promocionado", async () => {
    await db.insert(promotions).values({ id: "pr-cono", name: "Cono -10 %", kind: "percent", value: 10, scope: "product", productId: IDS.cono });
    // 2 conos 400 (promo 40) + 1 copa 350 = 750; promocionado 710; manual 10 % = 71; base 639; IVA 95,85 -> 96; total 735
    const r = await ok(sell({ lines: [{ productId: IDS.cono, qty: 2 }, { productId: IDS.copa, qty: 1 }], manualDiscount: pct(1000) }));
    expect(r.sale).toMatchObject({ subtotalCents: 750, discountCents: 111, manualDiscountCents: 71, taxCents: 96, totalCents: 735 });
    const byName = new Map(r.items.map((i) => [i.name, i]));
    expect(byName.get("Cono")).toMatchObject({ discountCents: 76, lineTotalCents: 324, promotionId: "pr-cono" });
    expect(byName.get("Copa")).toMatchObject({ discountCents: 35, lineTotalCents: 315, promotionId: null });
  });

  it("prorrateo con restos suma exacta al centavo", async () => {
    // cono 200, copa 350, agua 100 -> 650; 7,77 % = 50,505 -> 51 (half-up); pesos 200/350/100
    const r = await ok(sell({ lines: [{ productId: IDS.cono, qty: 1 }, { productId: IDS.copa, qty: 1 }, { productId: IDS.agua, qty: 1 }], manualDiscount: pct(777) }, IDS.admin));
    expect(r.sale.manualDiscountCents).toBe(51);
    // exactos: 15,69 / 27,46 / 7,85 -> piso 15 + 27 + 7 = 49; sobran 2 -> mayores restos (.85 agua, .69 cono)
    const d = new Map(r.items.map((i) => [i.name, i.discountCents]));
    expect(d.get("Cono")).toBe(16);
    expect(d.get("Copa")).toBe(27);
    expect(d.get("Agua")).toBe(8);
    expect(sum(r.items.map((i) => i.discountCents))).toBe(51);
    expect(r.sale.totalCents).toBe(599 + 90); // base 599, IVA 89,85 -> 90
  });

  it("IVA half-up sobre la base final (monto fijo del administrador)", async () => {
    // agua 100 - 90 = base 10; IVA 1,5 -> 2; total 12
    const r = await ok(sell({ lines: [{ productId: IDS.agua, qty: 1 }], manualDiscount: amt(90), payment: cash(12) }, IDS.admin));
    expect(r.sale).toMatchObject({ discountCents: 90, taxCents: 2, totalCents: 12 });
    expect(r.changeCents).toBe(0);
  });
});

describe("topes por rol", () => {
  it("cajero: 10 % pasa, 10,01 % se rechaza sin guardar nada", async () => {
    await ok(sell({ manualDiscount: pct(1000) }));
    const before = { sales: await count("sales"), movements: await count("stock_movements"), inv: await count("invoices") };
    expect(await codeOf(sell({ manualDiscount: pct(1001) }))).toBe("DESCUENTO_EXCEDE_TOPE");
    expect(await count("sales")).toBe(before.sales);
    expect(await count("stock_movements")).toBe(before.movements);
    expect(await count("invoices")).toBe(before.inv);
    expect(await stock(IDS.helado)).toBe(900);
  });

  it("cajero en monto: tope equivalente sobre el subtotal promocionado", async () => {
    expect(await codeOf(sell({ manualDiscount: amt(51) }))).toBe("DESCUENTO_EXCEDE_TOPE"); // 51/500 > 10 %
    expect(await codeOf(sell({ manualDiscount: amt(50) }))).toBeUndefined();
  });

  it("el tope sale del ajuste discount_max_bps y por defecto es 10 %", async () => {
    await db.update(settings).set({ value: "2000" }).where(eq(settings.key, "discount_max_bps"));
    expect(await codeOf(sell({ manualDiscount: pct(2000) }))).toBeUndefined();
    expect(await codeOf(sell({ manualDiscount: pct(2001) }))).toBe("DESCUENTO_EXCEDE_TOPE");
    await db.update(settings).set({ value: "0" }).where(eq(settings.key, "discount_max_bps"));
    expect(await codeOf(sell({ manualDiscount: pct(50) }))).toBe("DESCUENTO_EXCEDE_TOPE"); // 0,5 % con tope 0
    await db.delete(settings).where(eq(settings.key, "discount_max_bps"));
    expect(await codeOf(sell({ manualDiscount: pct(1000) }))).toBeUndefined();
    expect(await codeOf(sell({ manualDiscount: pct(1001) }))).toBe("DESCUENTO_EXCEDE_TOPE");
    await db.insert(settings).values({ key: "discount_max_bps", value: "abc" });
    expect(await codeOf(sell({ manualDiscount: pct(100) }))).toBe("CONFIG_INVALIDA");
  });

  it("administrador sin tope: 50 % y 100 % pasan; más del 100 % o más que la base no", async () => {
    const r = await ok(sell({ manualDiscount: pct(5000) }, IDS.admin));
    expect(r.sale).toMatchObject({ manualDiscountCents: 250, manualDiscountBy: IDS.admin });
    expect(await codeOf(sell({ manualDiscount: pct(10001) }, IDS.admin))).toBe("DESCUENTO_INVALIDO");
    expect(await codeOf(sell({ manualDiscount: amt(501) }, IDS.admin))).toBe("DESCUENTO_EXCEDE_BASE");
  });

  it("descuento 100 %: total $0,00 permitido (sin CHECK roto); factura emitida y stock descontado", async () => {
    const r = await ok(sell({ manualDiscount: pct(10000, "Cortesía de la casa"), payment: cash(0) }, IDS.admin));
    expect(r.sale).toMatchObject({ subtotalCents: 500, discountCents: 500, taxCents: 0, totalCents: 0, manualDiscountCents: 500 });
    expect(r.items.every((i) => i.lineTotalCents === 0)).toBe(true);
    expect(r.invoice.status).toBe("emitida");
    expect(await stock(IDS.helado)).toBe(900);
    const d = await getInvoiceDetail({ db }, r.invoice.id);
    expect(d!.totals).toMatchObject({ baseCents: 0, totalCents: 0, manualDiscountCents: 500 });
  });

  it("cajero con tope 100 % configurado puede llegar al 100 %", async () => {
    await db.update(settings).set({ value: "10000" }).where(eq(settings.key, "discount_max_bps"));
    expect((await ok(sell({ manualDiscount: pct(10000), payment: cash(0) }))).sale.totalCents).toBe(0);
  });
});

describe("motivo y forma", () => {
  it("motivo obligatorio (3 a 120): nada se guarda", async () => {
    for (const reason of ["", "  ", "ab", "x".repeat(121)]) {
      expect(await codeOf(sell({ manualDiscount: pct(500, reason) }))).toBe("DESCUENTO_MOTIVO_REQUERIDO");
    }
    expect(await codeOf(sell({ manualDiscount: { kind: "percent", bps: 500 } as never }))).toBe("DESCUENTO_MOTIVO_REQUERIDO");
    expect(await count("sales")).toBe(0);
    const r = await ok(sell({ manualDiscount: pct(500, "  abc  ") }));
    expect(r.sale.manualDiscountReason).toBe("abc");
  });

  it("tipo o valores inválidos", async () => {
    expect(await codeOf(sell({ manualDiscount: { kind: "otro", reason: "abc" } as never }))).toBe("DESCUENTO_INVALIDO");
    expect(await codeOf(sell({ manualDiscount: pct(0) }))).toBe("DESCUENTO_INVALIDO");
    expect(await codeOf(sell({ manualDiscount: amt(0) }))).toBe("DESCUENTO_INVALIDO");
    expect(await codeOf(sell({ manualDiscount: pct(5.5) }))).toBe("DESCUENTO_INVALIDO");
    expect(await count("sales")).toBe(0);
  });

  it("el cliente no puede colar columnas ni totales: solo kind/valor/motivo cuentan", async () => {
    const r = await ok(sell({ manualDiscount: { ...pct(1000), cents: 499, totalCents: 1, manualDiscountBy: IDS.admin } as never }));
    expect(r.sale).toMatchObject({ manualDiscountCents: 50, totalCents: 518, manualDiscountBy: IDS.cashier });
  });
});

describe("atomicidad y rollback", () => {
  it("sin stock: rollback total aun con descuento (sin venta, factura ni avance del contador)", async () => {
    await resetFixtures(db, { helado: 50, cono: 10 }); // 2 conos necesitan 100 g
    expect(await codeOf(sell({ manualDiscount: pct(1000) }))).toBe("STOCK_INSUFICIENTE");
    expect(await count("sales")).toBe(0);
    expect(await count("sale_items")).toBe(0);
    expect(await count("invoices")).toBe(0);
    expect((await db.select().from(counters).where(eq(counters.name, "invoice")))[0].value).toBe(0);
    expect(await stock(IDS.helado)).toBe(50);
  });

  it("efectivo menor al total CON descuento: rechazado, intento por el monto descontado, sin venta", async () => {
    // total con 10 % = 518; 500 no alcanza
    expect(await codeOf(sell({ manualDiscount: pct(1000), payment: cash(500) }))).toBe("EFECTIVO_INSUFICIENTE");
    expect(await count("sales")).toBe(0);
    expect(await db.select().from(paymentAttempts)).toMatchObject([{ status: "rechazado", amountCents: 518, saleId: null }]);
    // y con 518 exactos alcanza
    expect((await ok(sell({ manualDiscount: pct(1000), payment: cash(518) }))).changeCents).toBe(0);
  });

  it("descuento inválido no deja intentos de pago ni venta", async () => {
    await codeOf(sell({ manualDiscount: pct(1001) }));
    expect(await count("payment_attempts")).toBe(0);
  });

  it("los CHECK de la BD rechazan descuentos manuales negativos o bps fuera de rango", async () => {
    const r = await ok(sell());
    await expect(db.update(sales).set({ manualDiscountCents: -1 }).where(eq(sales.id, r.sale.id))).rejects.toThrow();
    await expect(db.update(sales).set({ manualDiscountBps: 10001 }).where(eq(sales.id, r.sale.id))).rejects.toThrow();
    await expect(db.update(sales).set({ manualDiscountBps: -1 }).where(eq(sales.id, r.sale.id))).rejects.toThrow();
    await db.update(sales).set({ manualDiscountBps: 10000, manualDiscountCents: 5 }).where(eq(sales.id, r.sale.id));
  });
});

describe("idempotencia con descuento", () => {
  const key = "disc-key-0000000001";

  it("reintento con la misma clave y descuento devuelve la misma venta con el descuento y no duplica", async () => {
    const a = await ok(sell({ manualDiscount: pct(1000), idempotencyKey: key }));
    const b = await ok(sell({ manualDiscount: pct(1000), idempotencyKey: key }));
    expect(a.replayed).toBeUndefined();
    expect(b.replayed).toBe(true);
    expect(b.sale.id).toBe(a.sale.id);
    expect(b.invoice.numberLabel).toBe(a.invoice.numberLabel);
    expect(b.totals).toMatchObject({ discountCents: 50, promoDiscountCents: 0, manualDiscountCents: 50, manualDiscountBps: 1000, manualDiscountReason: "Cliente frecuente", totalCents: 518 });
    expect(await count("sales")).toBe(1);
    expect(await count("stock_movements")).toBe(2);
    expect(await count("invoices")).toBe(1);
  });

  it("misma clave con otro descuento (o sin descuento) es CLAVE_IDEMPOTENCIA_EN_USO", async () => {
    await ok(sell({ manualDiscount: pct(1000), idempotencyKey: key }));
    expect(await codeOf(sell({ manualDiscount: pct(500), idempotencyKey: key }))).toBe("CLAVE_IDEMPOTENCIA_EN_USO");
    expect(await codeOf(sell({ manualDiscount: amt(50), idempotencyKey: key }))).toBe("CLAVE_IDEMPOTENCIA_EN_USO");
    expect(await codeOf(sell({ manualDiscount: pct(1000, "Otro motivo"), idempotencyKey: key }))).toBe("CLAVE_IDEMPOTENCIA_EN_USO");
    expect(await codeOf(sell({ idempotencyKey: key }))).toBe("CLAVE_IDEMPOTENCIA_EN_USO");
    expect(await count("sales")).toBe(1);
  });

  it("venta sin descuento y reintento con descuento también es conflicto", async () => {
    await ok(sell({ idempotencyKey: key }));
    expect(await codeOf(sell({ manualDiscount: pct(1000), idempotencyKey: key }))).toBe("CLAVE_IDEMPOTENCIA_EN_USO");
  });

  it("monto fijo: replay reconoce el mismo monto", async () => {
    await ok(sell({ manualDiscount: amt(50), idempotencyKey: key }));
    expect((await ok(sell({ manualDiscount: amt(50), idempotencyKey: key }))).replayed).toBe(true);
    expect(await codeOf(sell({ manualDiscount: amt(40), idempotencyKey: key }))).toBe("CLAVE_IDEMPOTENCIA_EN_USO");
  });
});

describe("anulación y reportes con descuento", () => {
  it("anular repone el stock igual y la factura anulada conserva el descuento", async () => {
    const r = await ok(sell({ manualDiscount: pct(1000) }));
    expect(await stock(IDS.helado)).toBe(900);
    const v = await voidInvoice(deps(), { invoiceId: r.invoice.id, reason: "Error de caja", userId: IDS.admin });
    expect(v.invoice.status).toBe("anulada");
    expect(await stock(IDS.helado)).toBe(1000);
    expect(await stock(IDS.conoU)).toBe(10);
    const [s] = await db.select().from(sales).where(eq(sales.id, r.sale.id));
    expect(s).toMatchObject({ status: "anulada", discountCents: 50, manualDiscountCents: 50, manualDiscountBps: 1000, manualDiscountReason: "Cliente frecuente", totalCents: 518 });
    const d = await getInvoiceDetail({ db }, r.invoice.id);
    expect(d!.invoice.status).toBe("anulada");
    expect(d!.totals).toMatchObject({ subtotalCents: 500, discountCents: 50, promoDiscountCents: 0, manualDiscountCents: 50, manualDiscountBps: 1000, manualDiscountReason: "Cliente frecuente", baseCents: 450, taxCents: 68, totalCents: 518 });
    expect(sum((await db.select().from(saleItems)).map((i) => i.discountCents))).toBe(50);
  });

  it("detalle de factura separa promociones y descuento manual", async () => {
    await db.insert(promotions).values({ id: "pr-cono", name: "Cono -10 %", kind: "percent", value: 10, scope: "product", productId: IDS.cono });
    const r = await ok(sell({ lines: [{ productId: IDS.cono, qty: 2 }, { productId: IDS.copa, qty: 1 }], manualDiscount: amt(71) }, IDS.admin));
    const d = await getInvoiceDetail({ db }, r.invoice.id);
    expect(d!.totals).toMatchObject({ discountCents: 111, promoDiscountCents: 40, manualDiscountCents: 71, manualDiscountBps: null });
  });

  it("el dashboard sigue consistente (pagos == total) y los descuentos suman promo + manual", async () => {
    await db.insert(promotions).values({ id: "pr-cono", name: "Cono -10 %", kind: "percent", value: 10, scope: "product", productId: IDS.cono });
    await ok(sell({ manualDiscount: pct(1000) })); // cono promo 40 + manual 46 (10 % de 460) = 86
    await ok(sell({ lines: [{ productId: IDS.copa, qty: 1 }], manualDiscount: amt(35), payment: { method: "tarjeta", last4: "4242" } }, IDS.admin));
    await ok(sell({ lines: [{ productId: IDS.agua, qty: 1 }] }));
    const anulada = await ok(sell({ lines: [{ productId: IDS.agua, qty: 2 }], manualDiscount: pct(500) }));
    await voidInvoice(deps(), { invoiceId: anulada.invoice.id, reason: "Cliente se arrepintió", userId: IDS.admin });

    const dash = await getDashboard({ db }, { from: NOW - 1000, to: NOW + 1000 });
    // venta1: subtotal 500, promo 40, manual 46 (10 % de 460), base 414, IVA 62,1 -> 62, total 476
    // venta2: 350 - 35 = 315, IVA 47,25 -> 47, total 362
    // venta3: 100, IVA 15, total 115
    expect(dash.sales).toMatchObject({ count: 3, subtotalCents: 950, discountCents: 40 + 46 + 35, taxCents: 62 + 47 + 15, totalCents: 476 + 362 + 115 });
    expect(dash.sales.subtotalCents - dash.sales.discountCents + dash.sales.taxCents).toBe(dash.sales.totalCents);
    expect(dash.consistent).toBe(true);
    expect(dash.voided.count).toBe(1);
    // ingresos por producto = suma de líneas ya descontadas
    expect(sum(dash.topProducts.map((p) => p.revenueCents))).toBe(950 - 121);
  });
});
