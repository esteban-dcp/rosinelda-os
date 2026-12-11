/**
 * Programa de puntos en createSale/voidInvoice: contador derivado, canje atómico, totales al centavo,
 * carreras, rollback, idempotencia y consistencia del tablero. Los números son de oráculo (a mano).
 */
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { categories, counters, customers, loyaltyRedemptions, paymentAttempts, products, promotions, saleItems, sales, settings, supplies } from "@/lib/db/schema";
import { DomainError } from "@/lib/domain/errors";
import { getInvoiceDetail } from "./invoices";
import { getLoyaltyStatus, reserveRedemption } from "./loyalty";
import { createSale, voidInvoice, type CreateSaleInput } from "./sales";
import { createTestDb, IDS, resetFixtures } from "./test-fixtures";
import { runCheckout } from "@/app/panel/pos/checkout-core";

let db: Db;
let cleanup: () => void;
beforeAll(async () => {
  const x = await createTestDb();
  db = x.db;
  cleanup = x.cleanup;
});
afterAll(() => cleanup());

let t = 1_700_000_000_000;
beforeEach(async () => {
  await resetFixtures(db);
  t = 1_700_000_000_000;
});
const deps = () => ({ db, now: () => (t += 1000) });
const cash = (receivedCents: number) => ({ method: "efectivo" as const, receivedCents });
const AGUA = [{ productId: IDS.agua, qty: 1 }];

async function ok(p: Promise<Awaited<ReturnType<typeof createSale>>>) {
  const r = await p;
  if (!r.ok) throw new Error("debía aprobarse");
  return r;
}
function buy(over: Partial<CreateSaleInput> = {}) {
  return ok(createSale(deps(), { cashierId: IDS.cashier, customerId: IDS.cliente, lines: AGUA, payment: cash(10_000), ...over }));
}
/** n compras del cliente (agua, sin receta). Devuelve las facturas. */
async function buyN(n: number, customerId: string | undefined = IDS.cliente) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(await buy(customerId === undefined ? { customerId: undefined } : { customerId }));
  return out;
}
const redeem = (productId: string, over: Partial<CreateSaleInput> = {}) =>
  buy({ lines: [{ productId, qty: 1 }, ...AGUA], loyaltyRedemption: { productId }, ...over });
async function codeOf(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    if (e instanceof DomainError) return e.code;
    throw e;
  }
  return undefined;
}
const count = async (tb: string) => Number((await db.all<{ n: number }>(sql.raw(`SELECT COUNT(*) AS n FROM ${tb}`)))[0].n);
const status = (id: string = IDS.cliente) => getLoyaltyStatus({ db }, id);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const setSetting = (key: string, value: string) =>
  db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });

describe("contador derivado", () => {
  it("umbrales 9/10/11/19/20: ganados = floor(compras / 10)", async () => {
    const seen: Record<number, [number, number, number]> = {};
    for (let n = 1; n <= 20; n++) {
      await buy();
      if ([9, 10, 11, 19, 20].includes(n)) {
        const s = await status();
        seen[n] = [s.earned, s.available, s.toNext];
      }
    }
    expect(seen).toEqual({ 9: [0, 0, 1], 10: [1, 1, 10], 11: [1, 1, 9], 19: [1, 1, 1], 20: [2, 2, 10] });
    expect(await status()).toMatchObject({ purchases: 20, every: 10, earned: 2, redeemed: 0, available: 2, enabled: true, accrues: true, capCents: 450 });
  });

  it("N configurable (5): el premio llega a la quinta compra", async () => {
    await setSetting("loyalty_every", "5");
    await buyN(4);
    expect((await status()).available).toBe(0);
    await buy();
    expect(await status()).toMatchObject({ every: 5, earned: 1, available: 1 });
  });

  it("Consumidor final no acumula ni canjea (ni con 10 ventas ni indicado de forma explícita)", async () => {
    await buyN(10, undefined);
    await buyN(10, IDS.consumidorFinal);
    expect(await status(IDS.consumidorFinal)).toMatchObject({ accrues: false, purchases: 0, earned: 0, available: 0 });
    const before = await count("sales");
    expect(await codeOf(redeem(IDS.cono, { customerId: undefined }))).toBe("PREMIO_CLIENTE_INVALIDO");
    expect(await codeOf(redeem(IDS.cono, { customerId: IDS.consumidorFinal }))).toBe("PREMIO_CLIENTE_INVALIDO");
    expect(await count("sales")).toBe(before);
    expect(await count("loyalty_redemptions")).toBe(0);
  });

  it("las ventas anuladas no cuentan como compras", async () => {
    const inv = await buyN(10);
    expect((await status()).available).toBe(1);
    await voidInvoice(deps(), { invoiceId: inv[4].invoice.id, userId: IDS.admin, reason: "Error de digitación" });
    expect(await status()).toMatchObject({ purchases: 9, earned: 0, available: 0 });
    expect(await codeOf(redeem(IDS.cono))).toBe("PREMIO_NO_DISPONIBLE");
  });

  it("cliente inexistente: CLIENTE_INVALIDO", async () => {
    expect(await codeOf(status("fantasma"))).toBe("CLIENTE_INVALIDO");
  });

  it("programa desactivado: el contador sigue, pero no se puede canjear", async () => {
    await buyN(10);
    await setSetting("loyalty_enabled", "0");
    expect(await status()).toMatchObject({ enabled: false, purchases: 10, available: 1 });
    expect(await codeOf(redeem(IDS.cono))).toBe("PREMIO_DESACTIVADO");
    expect(await count("loyalty_redemptions")).toBe(0);
  });
});

describe("canje: totales al centavo", () => {
  it("cono gratis: descuento de línea, venta, IVA y fila de canje coinciden", async () => {
    await buyN(10);
    // cono 200 + agua 100 = 300; premio 200; base 100; IVA 15; total 115
    const r = await redeem(IDS.cono);
    expect(r.totals).toMatchObject({ subtotalCents: 300, loyaltyDiscountCents: 200, discountCents: 200, baseCents: 100, taxCents: 15, totalCents: 115 });
    expect(r.sale).toMatchObject({ subtotalCents: 300, discountCents: 200, manualDiscountCents: 0, taxCents: 15, totalCents: 115 });
    const byName = new Map(r.items.map((i) => [i.name, i]));
    expect(byName.get("Cono")).toMatchObject({ discountCents: 200, lineTotalCents: 0 });
    expect(byName.get("Agua")).toMatchObject({ discountCents: 0, lineTotalCents: 100 });
    const [red] = await db.select().from(loyaltyRedemptions);
    expect(red).toMatchObject({ customerId: IDS.cliente, saleId: r.sale.id, productId: IDS.cono, discountCents: 200 });
    // la venta con premio también es compra: 11 compras, 1 canje activo, 0 disponibles
    expect(await status()).toMatchObject({ purchases: 11, earned: 1, redeemed: 1, available: 0, toNext: 9 });
    // el stock baja por receta aunque el helado sea gratis
    const [helado] = await db.select().from(supplies).where(eq(supplies.id, IDS.helado));
    expect(helado.stockQty).toBe(950);
  });

  it("premio + promoción + descuento manual: suma de líneas = venta; IVA half-up sobre la base final", async () => {
    await db.insert(promotions).values({ id: "pr-cono", name: "Cono -10 %", kind: "percent", value: 10, scope: "product", productId: IDS.cono });
    await buyN(10);
    // cono x2 (400, promo 40, neto unitario 180) + copa 350 = 750; premio 180; manual 10 % de 530 = 53 (18 cono / 35 copa)
    // descuento 273; base 477; IVA 71,55 -> 72; total 549
    const r = await buy({
      lines: [{ productId: IDS.cono, qty: 2 }, { productId: IDS.copa, qty: 1 }],
      loyaltyRedemption: { productId: IDS.cono },
      manualDiscount: { kind: "percent", bps: 1000, reason: "Cliente frecuente" },
    });
    expect(r.sale).toMatchObject({ subtotalCents: 750, discountCents: 273, manualDiscountCents: 53, taxCents: 72, totalCents: 549 });
    const byName = new Map(r.items.map((i) => [i.name, i]));
    expect(byName.get("Cono")).toMatchObject({ discountCents: 238, lineTotalCents: 162, promotionId: "pr-cono" });
    expect(byName.get("Copa")).toMatchObject({ discountCents: 35, lineTotalCents: 315 });
    expect(sum(r.items.map((i) => i.discountCents))).toBe(r.sale.discountCents);
    expect(sum(r.items.map((i) => i.lineTotalCents))).toBe(r.sale.subtotalCents - r.sale.discountCents);
    expect(r.sale.subtotalCents - r.sale.discountCents + r.sale.taxCents).toBe(r.sale.totalCents);
    const [red] = await db.select().from(loyaltyRedemptions);
    expect(red.discountCents).toBe(180);
    // la factura separa las tres partes: promo 40 + premio 180 + manual 53
    const d = await getInvoiceDetail({ db }, r.invoice.id);
    expect(d!.totals).toMatchObject({ discountCents: 273, promoDiscountCents: 40, loyaltyDiscountCents: 180, loyaltyProductId: IDS.cono, manualDiscountCents: 53, baseCents: 477, taxCents: 72, totalCents: 549 });
  });

  it("tope del premio: por defecto $4,50 y configurable", async () => {
    await db.insert(products).values({ id: "p-grande", categoryId: IDS.catHelados, name: "Copa grande", priceCents: 600 });
    await buyN(10);
    // 600 con tope 450: premio 450, base 150, IVA 22,5 -> 23, total 173
    const r = await buy({ lines: [{ productId: "p-grande", qty: 1 }], loyaltyRedemption: { productId: "p-grande" } });
    expect(r.totals).toMatchObject({ loyaltyDiscountCents: 450, baseCents: 150, taxCents: 23, totalCents: 173 });
    // anular libera el premio; con tope $1,50: copa 350 -> premio 150, base 200, IVA 30, total 230
    await voidInvoice(deps(), { invoiceId: r.invoice.id, userId: IDS.admin, reason: "Prueba de tope" });
    await setSetting("loyalty_reward_cap_cents", "150");
    const r2 = await redeem(IDS.copa);
    expect(r2.totals).toMatchObject({ loyaltyDiscountCents: 150, subtotalCents: 450, baseCents: 300 });
    expect((await db.select().from(loyaltyRedemptions).where(eq(loyaltyRedemptions.saleId, r2.sale.id)))[0].discountCents).toBe(150);
  });

  it("tope en $0: el premio no tiene valor y no se consume", async () => {
    await buyN(10);
    await setSetting("loyalty_reward_cap_cents", "0");
    expect(await codeOf(redeem(IDS.cono))).toBe("PREMIO_SIN_VALOR");
    expect((await status()).available).toBe(1);
  });

  it("cantidad > 1: solo una unidad es gratis", async () => {
    await buyN(10);
    // 3 conos = 600; premio 200; base 400; IVA 60; total 460
    const r = await buy({ lines: [{ productId: IDS.cono, qty: 3 }], loyaltyRedemption: { productId: IDS.cono } });
    expect(r.totals).toMatchObject({ subtotalCents: 600, loyaltyDiscountCents: 200, baseCents: 400, taxCents: 60, totalCents: 460 });
    expect(r.items[0]).toMatchObject({ qty: 3, discountCents: 200, lineTotalCents: 400 });
  });

  it("premio que cubre todo el pedido: total $0,00 y pago de $0", async () => {
    await buyN(10);
    const r = await buy({ lines: [{ productId: IDS.cono, qty: 1 }], loyaltyRedemption: { productId: IDS.cono }, payment: cash(0) });
    expect(r.sale).toMatchObject({ discountCents: 200, taxCents: 0, totalCents: 0 });
  });

  it("el cajero también puede canjear; el tope de su descuento manual se mide sobre lo que queda tras el premio", async () => {
    await buyN(10);
    // cono 200 + agua 100 = 300, premio 200, resto 100: el cajero (10 %) puede 10 de 100, no 11
    expect(await codeOf(redeem(IDS.cono, { manualDiscount: { kind: "amount", cents: 11, reason: "Cortesía" } }))).toBe("DESCUENTO_EXCEDE_TOPE");
    expect(await count("loyalty_redemptions")).toBe(0);
    const r = await redeem(IDS.cono, { manualDiscount: { kind: "amount", cents: 10, reason: "Cortesía" } });
    expect(r.sale).toMatchObject({ discountCents: 210, manualDiscountCents: 10, manualDiscountBy: IDS.cashier });
  });
});

describe("validación en servidor", () => {
  it("producto no elegible (agua), línea ausente y forma inválida", async () => {
    await buyN(10);
    const before = { s: await count("sales"), a: await count("payment_attempts") };
    expect(await codeOf(buy({ lines: AGUA, loyaltyRedemption: { productId: IDS.agua } }))).toBe("PREMIO_PRODUCTO_NO_ELEGIBLE");
    expect(await codeOf(buy({ lines: AGUA, loyaltyRedemption: { productId: IDS.cono } }))).toBe("PREMIO_LINEA_INVALIDA");
    expect(await codeOf(buy({ lines: AGUA, loyaltyRedemption: { productId: "fantasma" } }))).toBe("PREMIO_LINEA_INVALIDA");
    expect(await codeOf(buy({ lines: AGUA, loyaltyRedemption: {} as never }))).toBe("PREMIO_INVALIDO");
    expect(await codeOf(buy({ lines: AGUA, loyaltyRedemption: { productId: 5 } as never }))).toBe("PREMIO_INVALIDO");
    expect(await count("sales")).toBe(before.s);
    expect(await count("payment_attempts")).toBe(before.a);
    expect(await count("loyalty_redemptions")).toBe(0);
    expect((await status()).available).toBe(1);
  });

  it("el cliente no puede dictar el valor: solo cuenta el productId", async () => {
    await buyN(10);
    const r = await buy({ lines: [{ productId: IDS.copa, qty: 1 }], loyaltyRedemption: { productId: IDS.copa, discountCents: 1, capCents: 9999 } as never });
    expect(r.totals.loyaltyDiscountCents).toBe(350);
  });

  it("sin premio disponible (9 compras): PREMIO_NO_DISPONIBLE sin efectos", async () => {
    await buyN(9);
    const before = { s: await count("sales"), a: await count("payment_attempts") };
    expect(await codeOf(redeem(IDS.cono))).toBe("PREMIO_NO_DISPONIBLE");
    expect(await count("sales")).toBe(before.s);
    expect(await count("payment_attempts")).toBe(before.a);
  });

  it("ajuste inválido al vender: CONFIG_INVALIDA", async () => {
    await buyN(10);
    await setSetting("loyalty_every", "uno");
    expect(await codeOf(redeem(IDS.cono))).toBe("CONFIG_INVALIDA");
  });
});

describe("anulación: liberar y acotar", () => {
  it("anular la venta que canjeó libera el premio y se puede canjear de nuevo", async () => {
    await buyN(10);
    const r = await redeem(IDS.cono);
    expect((await status()).available).toBe(0);
    expect(await codeOf(redeem(IDS.copa))).toBe("PREMIO_NO_DISPONIBLE");
    await voidInvoice(deps(), { invoiceId: r.invoice.id, userId: IDS.admin, reason: "Canje equivocado" });
    expect(await status()).toMatchObject({ purchases: 10, redeemed: 0, available: 1 });
    expect(await count("loyalty_redemptions")).toBe(1); // la fila se conserva (historial); solo deja de estar activa
    const again = await redeem(IDS.copa);
    expect(again.totals.loyaltyDiscountCents).toBe(350);
    expect(await status()).toMatchObject({ purchases: 11, redeemed: 1, available: 0 });
  });

  it("anular una compra anterior cuyo premio ya se canjeó: disponibles acotados a 0, sin clawback", async () => {
    const inv = await buyN(10);
    await redeem(IDS.cono); // 11 compras, 1 canje
    await voidInvoice(deps(), { invoiceId: inv[0].invoice.id, userId: IDS.admin, reason: "Error 1" });
    expect(await status()).toMatchObject({ purchases: 10, earned: 1, redeemed: 1, available: 0 });
    await voidInvoice(deps(), { invoiceId: inv[1].invoice.id, userId: IDS.admin, reason: "Error 2" });
    // 9 compras: ganados 0 con 1 canje activo -> -1 acotado a 0; no se revierte la venta del premio
    expect(await status()).toMatchObject({ purchases: 9, earned: 0, redeemed: 1, available: 0 });
    expect(await codeOf(redeem(IDS.cono))).toBe("PREMIO_NO_DISPONIBLE");
    expect((await db.select().from(sales).where(eq(sales.customerId, IDS.cliente))).filter((s) => s.status === "completada")).toHaveLength(9);
  });
});

describe("atomicidad y carreras", () => {
  it("dos cobros simultáneos con el mismo premio: solo uno gana, el otro falla sin dejar nada", async () => {
    await buyN(10);
    const stockBefore = (await db.select().from(supplies).where(eq(supplies.id, IDS.helado)))[0].stockQty;
    const call = () => redeem(IDS.cono);
    const res = await Promise.allSettled([call(), call()]);
    const won = res.filter((r) => r.status === "fulfilled");
    const lost = res.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
    expect(won).toHaveLength(1);
    expect(lost).toHaveLength(1);
    expect((lost[0].reason as DomainError).code).toBe("PREMIO_NO_DISPONIBLE");
    expect(await count("loyalty_redemptions")).toBe(1);
    expect(await count("sales")).toBe(11);
    expect(await count("invoices")).toBe(11);
    // el perdedor no descontó stock ni consumió secuencial: solo el ganador (cono 50 g)
    expect((await db.select().from(supplies).where(eq(supplies.id, IDS.helado)))[0].stockQty).toBe(stockBefore - 50);
    expect((await db.select().from(counters).where(eq(counters.name, "invoice")))[0].value).toBe(11);
    expect(await status()).toMatchObject({ purchases: 11, redeemed: 1, available: 0 });
  });

  it("5 cobros simultáneos con 2 premios ganados: exactamente 2 canjean", async () => {
    await buyN(20);
    const res = await Promise.allSettled(Array.from({ length: 5 }, () => redeem(IDS.cono)));
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(2);
    expect(await count("loyalty_redemptions")).toBe(2);
    expect((await status()).available).toBe(0);
  });

  it("reserveRedemption (INSERT condicional): la segunda reserva del mismo premio devuelve false", async () => {
    await buyN(10);
    // Dos ventas ya insertadas (como en createSale, antes de reservar); cada una se excluye a sí misma.
    const mk = async (id: string) =>
      db.insert(sales).values({ id, cashierId: IDS.cashier, customerId: IDS.cliente, subtotalCents: 200, taxCents: 0, totalCents: 200, ivaBps: 0, createdAt: t += 1000 });
    await mk("s-a");
    await mk("s-b");
    const args = { customerId: IDS.cliente, productId: IDS.cono, discountCents: 200, every: 10, nowMs: t };
    expect(await db.transaction((tx) => reserveRedemption(tx, { ...args, saleId: "s-a" }))).toBe(true);
    expect(await db.transaction((tx) => reserveRedemption(tx, { ...args, saleId: "s-b" }))).toBe(false);
    expect(await count("loyalty_redemptions")).toBe(1);
    // un cliente con 9 compras: la venta que se está creando NO cuenta como compra de su propio canje
    await db.insert(customers).values({ id: "cu-9", docType: "cedula", docNumber: "1000000009", name: "Nueve" });
    for (let i = 0; i < 9; i++) await db.insert(sales).values({ cashierId: IDS.cashier, customerId: "cu-9", subtotalCents: 100, taxCents: 0, totalCents: 100, ivaBps: 0 });
    await db.insert(sales).values({ id: "s-9", cashierId: IDS.cashier, customerId: "cu-9", subtotalCents: 100, taxCents: 0, totalCents: 100, ivaBps: 0 });
    expect(await db.transaction((tx) => reserveRedemption(tx, { ...args, customerId: "cu-9", saleId: "s-9" }))).toBe(false);
  });

  it("rollback total si falla un paso posterior a la reserva: ni venta, ni canje, ni stock, ni secuencial", async () => {
    await buyN(10);
    await db.delete(settings).where(eq(settings.key, "invoice_point")); // falla al numerar, ya reservado el premio
    const snap = async () => ({
      sales: await count("sales"),
      items: await count("sale_items"),
      red: await count("loyalty_redemptions"),
      mov: await count("stock_movements"),
      att: await count("payment_attempts"),
      helado: (await db.select().from(supplies).where(eq(supplies.id, IDS.helado)))[0].stockQty,
      counter: (await db.select().from(counters).where(eq(counters.name, "invoice")))[0].value,
    });
    const before = await snap();
    expect(await codeOf(redeem(IDS.cono))).toBe("CONFIG_INVALIDA");
    expect(await snap()).toEqual(before);
    await setSetting("invoice_point", "001");
    expect((await status()).available).toBe(1); // el premio sigue disponible
    await redeem(IDS.cono);
  });

  it("rollback si falta stock: no queda canje y el premio sigue disponible", async () => {
    await buyN(10);
    await db.update(supplies).set({ stockQty: 10 }).where(eq(supplies.id, IDS.helado)); // un cono necesita 50 g
    expect(await codeOf(redeem(IDS.cono))).toBe("STOCK_INSUFICIENTE");
    expect(await count("loyalty_redemptions")).toBe(0);
    expect(await count("sales")).toBe(10);
    expect((await status()).available).toBe(1);
  });

  it("pago rechazado o efectivo insuficiente: el premio no se consume", async () => {
    await buyN(10);
    const rejected = await createSale(deps(), { cashierId: IDS.cashier, customerId: IDS.cliente, lines: [{ productId: IDS.cono, qty: 1 }], loyaltyRedemption: { productId: IDS.cono }, payment: { method: "tarjeta", last4: "0000" } });
    expect(rejected.ok).toBe(false);
    expect(await codeOf(redeem(IDS.cono, { payment: cash(1) }))).toBe("EFECTIVO_INSUFICIENTE"); // total 115, recibe 1
    expect(await count("loyalty_redemptions")).toBe(0);
    expect(await count("sales")).toBe(10);
    expect((await status()).available).toBe(1);
    expect((await db.select().from(paymentAttempts).where(eq(paymentAttempts.status, "rechazado"))).length).toBe(2);
    await redeem(IDS.cono); // y luego sí se puede
  });
});

describe("idempotencia con canje", () => {
  const key = "loy-key-000000000001";

  it("misma clave y mismo canje: devuelve la misma venta y no consume otro premio", async () => {
    await buyN(20);
    const a = await redeem(IDS.cono, { idempotencyKey: key });
    const b = await redeem(IDS.cono, { idempotencyKey: key });
    expect(a.replayed).toBeUndefined();
    expect(b.replayed).toBe(true);
    expect(b.sale.id).toBe(a.sale.id);
    expect(b.totals).toMatchObject({ loyaltyDiscountCents: 200, promoDiscountCents: 0, discountCents: 200, totalCents: 115 });
    expect(await count("loyalty_redemptions")).toBe(1);
    expect(await count("sales")).toBe(21);
    expect((await status()).available).toBe(1); // 2 ganados - 1 canje
  });

  it("misma clave con otro canje, sin canje, o canje tras una venta normal: CLAVE_IDEMPOTENCIA_EN_USO", async () => {
    await buyN(10);
    const lines = [{ productId: IDS.cono, qty: 1 }, { productId: IDS.copa, qty: 1 }, ...AGUA];
    await buy({ lines, loyaltyRedemption: { productId: IDS.cono }, idempotencyKey: key });
    // mismo carrito, solo cambia el canje
    expect(await codeOf(buy({ lines, loyaltyRedemption: { productId: IDS.copa }, idempotencyKey: key }))).toBe("CLAVE_IDEMPOTENCIA_EN_USO");
    expect(await codeOf(buy({ lines, idempotencyKey: key }))).toBe("CLAVE_IDEMPOTENCIA_EN_USO");
    const key2 = "loy-key-000000000002";
    await buy({ lines, idempotencyKey: key2 });
    expect(await codeOf(buy({ lines, loyaltyRedemption: { productId: IDS.cono }, idempotencyKey: key2 }))).toBe("CLAVE_IDEMPOTENCIA_EN_USO");
    expect(await count("loyalty_redemptions")).toBe(1);
  });
});

describe("tablero y permisos", () => {
  it("checkout (acción del POS): cajero y administrador canjean; Consumidor final recibe un error claro", async () => {
    await buyN(20);
    const base = { lines: [{ productId: IDS.cono, qty: 1 }], loyaltyRedemption: { productId: IDS.cono }, payment: cash(10_000) };
    const asCashier = await runCheckout(deps(), { id: IDS.cashier, role: "cajero" }, { ...base, customerId: IDS.cliente });
    expect(asCashier).toMatchObject({ ok: true, loyaltyDiscountCents: 200, totalCents: 0 });
    const asAdmin = await runCheckout(deps(), { id: IDS.admin, role: "admin" }, { ...base, customerId: IDS.cliente });
    expect(asAdmin).toMatchObject({ ok: true, loyaltyDiscountCents: 200 });
    expect(await runCheckout(deps(), { id: IDS.cashier, role: "cajero" }, { ...base, customerId: IDS.cliente })).toMatchObject({ ok: false, kind: "validacion", code: "PREMIO_NO_DISPONIBLE" });
    expect(await runCheckout(deps(), { id: IDS.cashier, role: "cajero" }, base)).toMatchObject({ ok: false, kind: "validacion", code: "PREMIO_CLIENTE_INVALIDO" });
    expect(await runCheckout(deps(), null, { ...base, customerId: IDS.cliente })).toMatchObject({ ok: false, kind: "no_autorizado", status: 401 });
    // forma inválida del canje (el esquema solo deja pasar productId)
    expect(await runCheckout(deps(), { id: IDS.cashier, role: "cajero" }, { ...base, customerId: IDS.cliente, loyaltyRedemption: { productId: "" } })).toMatchObject({ ok: false, kind: "validacion", code: "DATOS_INVALIDOS" });
  });

  it("tras la venta el resultado trae el estado de fidelidad para el mensaje de caja", async () => {
    await buyN(8);
    const r = await runCheckout(deps(), { id: IDS.cashier, role: "cajero" }, { lines: AGUA, customerId: IDS.cliente, payment: cash(1000) });
    expect(r).toMatchObject({ ok: true, loyalty: { purchases: 9, every: 10, cycle: 9, available: 0, earnedNow: false, redeemedNow: false } });
    const r10 = await runCheckout(deps(), { id: IDS.cashier, role: "cajero" }, { lines: AGUA, customerId: IDS.cliente, payment: cash(1000) });
    expect(r10).toMatchObject({ ok: true, loyalty: { purchases: 10, available: 1, earnedNow: true } });
    const rr = await runCheckout(deps(), { id: IDS.cashier, role: "cajero" }, { lines: [{ productId: IDS.cono, qty: 1 }], loyaltyRedemption: { productId: IDS.cono }, customerId: IDS.cliente, payment: cash(1000) });
    expect(rr).toMatchObject({ ok: true, loyalty: { purchases: 11, cycle: 1, available: 0, earnedNow: false, redeemedNow: true } });
    // Consumidor final y programa desactivado: sin mensaje
    const cf = await runCheckout(deps(), { id: IDS.cashier, role: "cajero" }, { lines: AGUA, payment: cash(1000) });
    expect(cf).toMatchObject({ ok: true, loyalty: null });
    await setSetting("loyalty_enabled", "0");
    expect(await runCheckout(deps(), { id: IDS.cashier, role: "cajero" }, { lines: AGUA, customerId: IDS.cliente, payment: cash(1000) })).toMatchObject({ ok: true, loyalty: null });
  });

  it("las categorías cuyo tipo no es copa/cono/sabor no regalan (topping, bebida)", async () => {
    await db.insert(categories).values({ id: "c-top", name: "Toppings", kind: "topping" });
    await db.insert(products).values({ id: "p-top", categoryId: "c-top", name: "Chispas", priceCents: 50 });
    await buyN(10);
    expect(await codeOf(buy({ lines: [{ productId: "p-top", qty: 1 }], loyaltyRedemption: { productId: "p-top" } }))).toBe("PREMIO_PRODUCTO_NO_ELEGIBLE");
    await db.update(categories).set({ kind: "sabor" }).where(eq(categories.id, "c-top"));
    expect((await buy({ lines: [{ productId: "p-top", qty: 1 }], loyaltyRedemption: { productId: "p-top" } })).totals.loyaltyDiscountCents).toBe(50);
    expect((await db.select().from(saleItems).where(eq(saleItems.productId, "p-top")))[0].lineTotalCents).toBe(0);
  });
});
