import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import {
  counters,
  invoices,
  paymentAttempts,
  products,
  promotions,
  saleItems,
  sales,
  stockMovements,
  supplies,
} from "@/lib/db/schema";
import { DomainError } from "@/lib/domain/errors";
import { createSale, StockInsuficienteError, voidInvoice } from "./sales";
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

async function stock(id: string) {
  const [s] = await db.select().from(supplies).where(eq(supplies.id, id));
  return s.stockQty;
}
async function counts() {
  const c = async (table: string) =>
    Number((await db.all<{ n: number }>(sql.raw(`SELECT COUNT(*) AS n FROM ${table}`)))[0].n);
  return {
    sales: await c("sales"),
    items: await c("sale_items"),
    invoices: await c("invoices"),
    movements: await c("stock_movements"),
    attempts: await c("payment_attempts"),
  };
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

describe("createSale: pagos", () => {
  it("efectivo con vuelto: totales al centavo, stock, movimientos y factura", async () => {
    // 2 conos (400) + 1 copa (350) = subtotal 750; IVA 15 % = 112,5 -> 113; total 863; recibe 1000 -> vuelto 137
    const r = await createSale(deps(), {
      cashierId: IDS.cashier,
      lines: [
        { productId: IDS.cono, qty: 2 },
        { productId: IDS.copa, qty: 1 },
      ],
      payment: cash(1000),
    });
    if (!r.ok) throw new Error("debía aprobarse");
    expect(r.totals.subtotalCents).toBe(750);
    expect(r.totals.discountCents).toBe(0);
    expect(r.totals.taxCents).toBe(113);
    expect(r.totals.totalCents).toBe(863);
    expect(r.changeCents).toBe(137);
    expect(r.sale).toMatchObject({
      status: "completada",
      subtotalCents: 750,
      taxCents: 113,
      totalCents: 863,
      ivaBps: 1500,
      customerId: IDS.consumidorFinal,
      createdAt: 1_700_000_000_000,
    });
    expect(r.items).toHaveLength(2);
    expect(r.invoice).toMatchObject({ number: 1, numberLabel: "001-001-000000001", status: "emitida", saleId: r.sale.id });

    // helado: 2*50 + 100 = 200; cono: 2
    expect(await stock(IDS.helado)).toBe(800);
    expect(await stock(IDS.conoU)).toBe(8);
    const mov = await db.select().from(stockMovements);
    expect(mov).toHaveLength(2);
    expect(mov.every((m) => m.type === "venta" && m.refType === "sale" && m.refId === r.sale.id && m.qty < 0)).toBe(true);
    expect(mov.find((m) => m.supplyId === IDS.helado)!.qty).toBe(-200);
    expect(mov.find((m) => m.supplyId === IDS.conoU)!.qty).toBe(-2);

    const [att] = await db.select().from(paymentAttempts);
    expect(att).toMatchObject({
      saleId: r.sale.id,
      method: "efectivo",
      status: "aprobado",
      amountCents: 863,
      cashReceivedCents: 1000,
      changeCents: 137,
    });
  });

  it("tarjeta aprobada", async () => {
    const r = await createSale(deps(), {
      cashierId: IDS.cashier,
      lines: [{ productId: IDS.agua, qty: 1 }],
      payment: { method: "tarjeta", last4: "4242" },
    });
    expect(r.ok).toBe(true);
    const [att] = await db.select().from(paymentAttempts);
    expect(att).toMatchObject({ method: "tarjeta", status: "aprobado", reference: "4242", amountCents: 115 });
  });

  it("tarjeta 0000 rechazada: sin venta, sin stock, sin factura; guarda el intento", async () => {
    const r = await createSale(deps(), {
      cashierId: IDS.cashier,
      lines: [{ productId: IDS.cono, qty: 1 }],
      payment: { method: "tarjeta", last4: "0000" },
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.status).toBe("rechazado");
    const [att] = await db.select().from(paymentAttempts);
    expect(att).toMatchObject({ id: r.attemptId, saleId: null, status: "rechazado", method: "tarjeta", reference: "0000", amountCents: 230 });
    expect(att.reason).toBeTruthy();
    expect(await counts()).toEqual({ sales: 0, items: 0, invoices: 0, movements: 0, attempts: 1 });
    expect(await stock(IDS.helado)).toBe(1000);
    expect(await counter()).toBe(0);
  });

  it("tarjeta con número completo: error y nada guardado", async () => {
    const e = await errorOf(
      createSale(deps(), {
        cashierId: IDS.cashier,
        lines: [{ productId: IDS.agua, qty: 1 }],
        payment: { method: "tarjeta", last4: "4111111111111111" },
      }),
    );
    expect(e.code).toBe("TARJETA_INVALIDA");
    expect(e.message).not.toContain("4111");
    expect(await counts()).toEqual({ sales: 0, items: 0, invoices: 0, movements: 0, attempts: 0 });
  });

  it("transferencia sin confirmar no vende; confirmada sí", async () => {
    const base = {
      cashierId: IDS.cashier,
      lines: [{ productId: IDS.agua, qty: 1 }],
    };
    const pend = await createSale(deps(), {
      ...base,
      payment: { method: "transferencia", reference: "TRF-0001", confirmed: false },
    });
    expect(pend.ok).toBe(false);
    if (pend.ok) return;
    expect(pend.status).toBe("pendiente");
    expect(await counts()).toMatchObject({ sales: 0, invoices: 0, movements: 0, attempts: 1 });
    const [a] = await db.select().from(paymentAttempts);
    expect(a).toMatchObject({ saleId: null, status: "pendiente", reference: "TRF-0001" });

    const ok = await createSale(deps(), {
      ...base,
      payment: { method: "transferencia", reference: "TRF-0001", confirmed: true },
    });
    expect(ok.ok).toBe(true);
    expect(await counts()).toMatchObject({ sales: 1, invoices: 1, attempts: 2 });
  });

  it("efectivo insuficiente: DomainError, sin venta, pero guarda el intento rechazado", async () => {
    const e = await errorOf(
      createSale(deps(), {
        cashierId: IDS.cashier,
        lines: [{ productId: IDS.cono, qty: 1 }], // total 230
        payment: cash(229),
      }),
    );
    expect(e).toBeInstanceOf(DomainError);
    expect(e.code).toBe("EFECTIVO_INSUFICIENTE");
    expect(await counts()).toEqual({ sales: 0, items: 0, invoices: 0, movements: 0, attempts: 1 });
    const [a] = await db.select().from(paymentAttempts);
    expect(a).toMatchObject({ saleId: null, status: "rechazado", method: "efectivo", cashReceivedCents: 229, amountCents: 230 });
    expect(await stock(IDS.helado)).toBe(1000);
  });
});

describe("createSale: stock", () => {
  it("sin stock: rollback total (sin venta, factura, movimientos, ni avance del contador)", async () => {
    await resetFixtures(db, { helado: 120, cono: 10 });
    // 3 conos piden 150 g de helado y hay 120
    const e = await errorOf(
      createSale(deps(), {
        cashierId: IDS.cashier,
        lines: [
          { productId: IDS.agua, qty: 1 },
          { productId: IDS.cono, qty: 3 },
        ],
        payment: cash(5000),
      }),
    );
    expect(e).toBeInstanceOf(StockInsuficienteError);
    expect(e.code).toBe("STOCK_INSUFICIENTE");
    const shortages = (e as StockInsuficienteError).shortages;
    expect(shortages).toHaveLength(1);
    expect(shortages[0]).toMatchObject({ supplyId: IDS.helado, needed: 150, available: 120, products: ["Cono"] });
    expect(e.message).toContain("Helado base");
    expect(e.message).toContain("Cono");

    expect(await counts()).toEqual({ sales: 0, items: 0, invoices: 0, movements: 0, attempts: 0 });
    expect(await stock(IDS.helado)).toBe(120);
    expect(await stock(IDS.conoU)).toBe(10);
    // Decisión: el secuencial se toma dentro de la misma transacción, así que un
    // fallo lo revierte y la numeración NO tiene huecos.
    expect(await counter()).toBe(0);
  });

  it("lista todos los faltantes de una vez", async () => {
    await resetFixtures(db, { helado: 10, cono: 0 });
    const e = await errorOf(
      createSale(deps(), {
        cashierId: IDS.cashier,
        lines: [
          { productId: IDS.cono, qty: 1 },
          { productId: IDS.copa, qty: 1 },
        ],
        payment: cash(5000),
      }),
    );
    const sh = (e as StockInsuficienteError).shortages;
    expect(sh.map((s) => s.supplyId).sort()).toEqual([IDS.conoU, IDS.helado].sort());
    const h = sh.find((s) => s.supplyId === IDS.helado)!;
    expect(h).toMatchObject({ needed: 150, available: 10 });
    expect(h.products.sort()).toEqual(["Cono", "Copa"]);
  });

  it("stock exacto: vende el último insumo y queda en 0", async () => {
    await resetFixtures(db, { helado: 50, cono: 1 });
    const r = await createSale(deps(), {
      cashierId: IDS.cashier,
      lines: [{ productId: IDS.cono, qty: 1 }],
      payment: cash(230),
    });
    expect(r.ok).toBe(true);
    expect(await stock(IDS.helado)).toBe(0);
    expect(await stock(IDS.conoU)).toBe(0);
    // y la siguiente ya no se puede
    const e = await errorOf(
      createSale(deps(), { cashierId: IDS.cashier, lines: [{ productId: IDS.cono, qty: 1 }], payment: cash(230) }),
    );
    expect(e.code).toBe("STOCK_INSUFICIENTE");
  });

  it("producto sin receta se vende sin descontar insumos", async () => {
    const r = await createSale(deps(), {
      cashierId: IDS.cashier,
      lines: [{ productId: IDS.agua, qty: 3 }],
      payment: cash(1000),
    });
    expect(r.ok).toBe(true);
    expect(await stock(IDS.helado)).toBe(1000);
    expect(await counts()).toMatchObject({ sales: 1, movements: 0 });
  });

  it("dos ventas concurrentes por la última unidad: exactamente una triunfa", async () => {
    await resetFixtures(db, { helado: 1000, cono: 1 });
    const attempt = () =>
      createSale(deps(), { cashierId: IDS.cashier, lines: [{ productId: IDS.cono, qty: 1 }], payment: cash(500) });
    const results = await Promise.allSettled([attempt(), attempt()]);
    const ok = results.filter((r) => r.status === "fulfilled");
    const failed = results.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
    expect(ok).toHaveLength(1);
    expect(failed).toHaveLength(1);
    expect(failed[0].reason.code).toBe("STOCK_INSUFICIENTE");
    expect(await stock(IDS.conoU)).toBe(0);
    expect(await stock(IDS.helado)).toBe(950);
    expect(await counts()).toMatchObject({ sales: 1, invoices: 1 });
  });

  it("20 ventas concurrentes: 20 números de factura distintos y consecutivos", async () => {
    const results = await Promise.all(
      Array.from({ length: 20 }, () =>
        createSale(deps(), { cashierId: IDS.cashier, lines: [{ productId: IDS.agua, qty: 1 }], payment: cash(200) }),
      ),
    );
    const nums = results.map((r) => (r.ok ? r.invoice.number : -1)).sort((a, b) => a - b);
    expect(nums).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    const labels = new Set(results.map((r) => (r.ok ? r.invoice.numberLabel : "")));
    expect(labels.size).toBe(20);
    expect(await counter()).toBe(20);
  });
});

describe("createSale: catálogo y validaciones", () => {
  it("producto inactivo no se vende", async () => {
    const e = await errorOf(
      createSale(deps(), { cashierId: IDS.cashier, lines: [{ productId: IDS.viejo, qty: 1 }], payment: cash(500) }),
    );
    expect(e.code).toBe("PRODUCTO_NO_DISPONIBLE");
    expect(await counts()).toEqual({ sales: 0, items: 0, invoices: 0, movements: 0, attempts: 0 });
  });

  it("producto inexistente, qty inválida y carrito vacío", async () => {
    const mk = (lines: { productId: string; qty: number }[]) =>
      createSale(deps(), { cashierId: IDS.cashier, lines, payment: cash(500) });
    expect((await errorOf(mk([{ productId: "nope", qty: 1 }]))).code).toBe("PRODUCTO_NO_DISPONIBLE");
    expect((await errorOf(mk([{ productId: IDS.agua, qty: 0 }]))).code).toBe("CANTIDAD_INVALIDA");
    expect((await errorOf(mk([{ productId: IDS.agua, qty: 1.5 }]))).code).toBe("CANTIDAD_INVALIDA");
    expect((await errorOf(mk([{ productId: IDS.agua, qty: 100 }]))).code).toBe("CANTIDAD_INVALIDA");
    expect((await errorOf(mk([]))).code).toBe("CARRITO_VACIO");
    expect(await counts()).toEqual({ sales: 0, items: 0, invoices: 0, movements: 0, attempts: 0 });
  });

  it("líneas repetidas del mismo producto se funden", async () => {
    const r = await createSale(deps(), {
      cashierId: IDS.cashier,
      lines: [
        { productId: IDS.agua, qty: 1 },
        { productId: IDS.agua, qty: 2 },
      ],
      payment: cash(1000),
    });
    if (!r.ok) throw new Error("debía aprobarse");
    expect(r.items).toHaveLength(1);
    expect(r.items[0].qty).toBe(3);
  });

  it("cliente indicado se respeta; cliente inexistente falla", async () => {
    const r = await createSale(deps(), {
      cashierId: IDS.cashier,
      customerId: IDS.cliente,
      lines: [{ productId: IDS.agua, qty: 1 }],
      payment: cash(500),
    });
    if (!r.ok) throw new Error("debía aprobarse");
    expect(r.sale.customerId).toBe(IDS.cliente);
    expect(r.invoice.customerId).toBe(IDS.cliente);
    const e = await errorOf(
      createSale(deps(), { cashierId: IDS.cashier, customerId: "x", lines: [{ productId: IDS.agua, qty: 1 }], payment: cash(500) }),
    );
    expect(e.code).toBe("CLIENTE_INVALIDO");
  });

  it("descuento por promoción reflejado en ítems y totales", async () => {
    await db.insert(promotions).values({
      id: "promo-copa",
      name: "10 % copas",
      kind: "percent",
      value: 10,
      scope: "product",
      productId: IDS.copa,
    });
    // 2 copas = 700; desc 70; base 630; IVA 94,5 -> 95; total 725
    const r = await createSale(deps(), {
      cashierId: IDS.cashier,
      lines: [{ productId: IDS.copa, qty: 2 }],
      payment: cash(1000),
    });
    if (!r.ok) throw new Error("debía aprobarse");
    expect(r.totals).toMatchObject({ subtotalCents: 700, discountCents: 70, baseCents: 630, taxCents: 95, totalCents: 725 });
    expect(r.sale).toMatchObject({ subtotalCents: 700, discountCents: 70, taxCents: 95, totalCents: 725 });
    expect(r.items[0]).toMatchObject({ discountCents: 70, lineTotalCents: 630, promotionId: "promo-copa" });
    expect(r.changeCents).toBe(275);
  });

  it("snapshot: cambiar el precio después no altera la venta hecha", async () => {
    const r = await createSale(deps(), {
      cashierId: IDS.cashier,
      lines: [{ productId: IDS.cono, qty: 1 }],
      payment: cash(500),
    });
    if (!r.ok) throw new Error("debía aprobarse");
    await db.update(products).set({ priceCents: 999, name: "Cono Premium" }).where(eq(products.id, IDS.cono));
    const [item] = await db.select().from(saleItems).where(eq(saleItems.saleId, r.sale.id));
    expect(item).toMatchObject({ name: "Cono", unitPriceCents: 200, lineTotalCents: 200 });
    const [sale] = await db.select().from(sales).where(eq(sales.id, r.sale.id));
    expect(sale.totalCents).toBe(230);
    // La siguiente venta ya toma el precio nuevo de la BD.
    const r2 = await createSale(deps(), { cashierId: IDS.cashier, lines: [{ productId: IDS.cono, qty: 1 }], payment: cash(2000) });
    if (!r2.ok) throw new Error("debía aprobarse");
    expect(r2.items[0]).toMatchObject({ name: "Cono Premium", unitPriceCents: 999 });
  });
});

describe("voidInvoice", () => {
  async function sellTwoConos() {
    const r = await createSale(deps(), {
      cashierId: IDS.cashier,
      lines: [{ productId: IDS.cono, qty: 2 }, { productId: IDS.copa, qty: 1 }],
      payment: cash(1000),
    });
    if (!r.ok) throw new Error("debía aprobarse");
    return r;
  }

  it("repone el stock exacto y marca estados; no borra histórico", async () => {
    const r = await sellTwoConos();
    expect(await stock(IDS.helado)).toBe(800);
    const before = await counts();

    const v = await voidInvoice(deps(), { invoiceId: r.invoice.id, reason: "  Error de caja  ", userId: IDS.admin });
    expect(v.invoice).toMatchObject({ status: "anulada", voidReason: "Error de caja", voidedBy: IDS.admin, voidedAt: 1_700_000_000_000 });
    expect(v.sale.status).toBe("anulada");
    expect(await stock(IDS.helado)).toBe(1000);
    expect(await stock(IDS.conoU)).toBe(10);

    const mov = await db.select().from(stockMovements);
    expect(mov.filter((m) => m.type === "venta")).toHaveLength(2);
    const anul = mov.filter((m) => m.type === "anulacion");
    expect(anul).toHaveLength(2);
    expect(anul.every((m) => m.qty > 0 && m.refType === "sale" && m.refId === r.sale.id && m.userId === IDS.admin)).toBe(true);
    // el ledger suma exactamente 0 por insumo
    const net = await db.all<{ n: number }>(sql`SELECT SUM(qty) AS n FROM stock_movements`);
    expect(Number(net[0].n)).toBe(0);

    // nada se borró: solo se añadieron movimientos
    expect(await counts()).toEqual({ ...before, movements: before.movements + 2 });
    expect(await db.select().from(invoices)).toHaveLength(1);
    expect(await db.select().from(sales)).toHaveLength(1);
    expect(await db.select().from(saleItems)).toHaveLength(2);
    expect(await db.select().from(paymentAttempts)).toHaveLength(1);
  });

  it("doble anulación falla sin reponer dos veces (secuencial)", async () => {
    const r = await sellTwoConos();
    await voidInvoice(deps(), { invoiceId: r.invoice.id, reason: "Primera vez", userId: IDS.admin });
    const e = await errorOf(voidInvoice(deps(), { invoiceId: r.invoice.id, reason: "Segunda vez", userId: IDS.admin }));
    expect(e.code).toBe("FACTURA_YA_ANULADA");
    expect(await stock(IDS.helado)).toBe(1000);
    expect(await stock(IDS.conoU)).toBe(10);
    expect((await db.select().from(stockMovements)).filter((m) => m.type === "anulacion")).toHaveLength(2);
    // el motivo original se conserva
    const [inv] = await db.select().from(invoices);
    expect(inv.voidReason).toBe("Primera vez");
  });

  it("doble anulación en paralelo repone una sola vez", async () => {
    const r = await sellTwoConos();
    const call = () => voidInvoice(deps(), { invoiceId: r.invoice.id, reason: "Anulación doble", userId: IDS.admin });
    const res = await Promise.allSettled([call(), call()]);
    expect(res.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const rej = res.find((x) => x.status === "rejected") as PromiseRejectedResult;
    expect(rej.reason.code).toBe("FACTURA_YA_ANULADA");
    expect(await stock(IDS.helado)).toBe(1000);
    expect(await stock(IDS.conoU)).toBe(10);
  });

  it("sin motivo (o demasiado corto) falla y no cambia nada", async () => {
    const r = await sellTwoConos();
    for (const reason of ["", "    ", "abc", " ab  "]) {
      const e = await errorOf(voidInvoice(deps(), { invoiceId: r.invoice.id, reason, userId: IDS.admin }));
      expect(e.code).toBe("MOTIVO_REQUERIDO");
    }
    const [inv] = await db.select().from(invoices);
    expect(inv.status).toBe("emitida");
    expect(await stock(IDS.helado)).toBe(800);
  });

  it("factura inexistente", async () => {
    const e = await errorOf(voidInvoice(deps(), { invoiceId: "nope", reason: "Motivo válido", userId: IDS.admin }));
    expect(e.code).toBe("FACTURA_NO_ENCONTRADA");
  });

  it("el número de la factura anulada no se reutiliza", async () => {
    const r = await sellTwoConos();
    await voidInvoice(deps(), { invoiceId: r.invoice.id, reason: "Anulada ya", userId: IDS.admin });
    const r2 = await createSale(deps(), { cashierId: IDS.cashier, lines: [{ productId: IDS.agua, qty: 1 }], payment: cash(500) });
    if (!r2.ok) throw new Error("debía aprobarse");
    expect(r2.invoice.number).toBe(2);
  });
});
