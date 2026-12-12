import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { invoices, settings } from "@/lib/db/schema";
import { signVerifyToken } from "@/lib/domain/verify-token";
import { createSale, voidInvoice } from "./sales";
import { createTestDb, IDS, resetFixtures } from "./test-fixtures";
import { getPublicVerification } from "./verify";

const SECRET = "t".repeat(40);
let db: Db;
let cleanup: () => void;
let t = 1_700_000_000_000;
beforeAll(async () => {
  const x = await createTestDb();
  db = x.db;
  cleanup = x.cleanup;
});
afterAll(() => cleanup());
beforeEach(async () => {
  await resetFixtures(db);
  t = 1_700_000_000_000;
});

const deps = () => ({ db, now: () => (t += 1000) });
async function buy(customerId?: string, lines: { productId: string; qty: number }[] = [{ productId: IDS.cono, qty: 2 }]) {
  const r = await createSale(deps(), {
    cashierId: IDS.cashier,
    customerId,
    lines,
    payment: { method: "efectivo", receivedCents: 10_000 },
  });
  if (!r.ok) throw new Error("debía aprobarse");
  return r;
}
const verify = (id: string) => getPublicVerification({ db }, signVerifyToken(id, SECRET), SECRET);

describe("getPublicVerification", () => {
  it("factura emitida: número, fecha, total, forma de pago y estado", async () => {
    const r = await buy(IDS.cliente);
    const v = await verify(r.invoice.id);
    expect(v).toMatchObject({
      numberLabel: r.invoice.numberLabel,
      totalCents: r.sale.totalCents,
      paymentMethods: ["efectivo"],
      status: "emitida",
      voidedAt: null,
    });
    expect(v!.createdAt).toBe(r.invoice.createdAt);
  });

  it("anulada: estado ANULADA con la fecha pero SIN el motivo", async () => {
    const r = await buy(IDS.cliente);
    const reason = "Motivo-secreto-de-anulacion";
    await voidInvoice(deps(), { invoiceId: r.invoice.id, reason, userId: IDS.admin });
    const v = await verify(r.invoice.id);
    expect(v!.status).toBe("anulada");
    expect(v!.voidedAt).toBeGreaterThan(r.invoice.createdAt);
    expect(JSON.stringify(v)).not.toContain(reason);
    expect(v!.loyalty).toBeNull();
  });

  it("firma inválida, id alterado, formato inválido o factura inexistente: todo null (indistinguible)", async () => {
    const r = await buy(IDS.cliente);
    const good = signVerifyToken(r.invoice.id, SECRET);
    const ghost = signVerifyToken("no-existe", SECRET); // firma válida, factura inexistente
    const [id, sig] = good.split(".");
    for (const bad of [ghost, `${id}.${sig.replace(/^./, sig[0] === "A" ? "B" : "A")}`, `${id}x.${sig}`, id, "", "a.b"]) {
      expect(await getPublicVerification({ db }, bad, SECRET)).toBeNull();
    }
    expect(await getPublicVerification({ db }, undefined, SECRET)).toBeNull();
    // Firmado con otro secreto: rechazado.
    expect(await getPublicVerification({ db }, signVerifyToken(r.invoice.id, "z".repeat(40)), SECRET)).toBeNull();
  });
});

describe("puntos en la verificación (F8)", () => {
  it("cliente identificado: progreso derivado 'X de N' sin recompensa", async () => {
    await buy(IDS.cliente);
    const r = await buy(IDS.cliente, [{ productId: IDS.agua, qty: 1 }]);
    expect((await verify(r.invoice.id))!.loyalty).toEqual({ cycle: 2, every: 10, rewardAvailable: false });
  });

  it("con 10 compras tiene un helado gratis disponible", async () => {
    let last!: Awaited<ReturnType<typeof buy>>;
    for (let i = 0; i < 10; i++) last = await buy(IDS.cliente, [{ productId: IDS.agua, qty: 1 }]);
    expect((await verify(last.invoice.id))!.loyalty).toEqual({ cycle: 0, every: 10, rewardAvailable: true });
  });

  it("Consumidor final: no hay bloque de puntos", async () => {
    const r = await buy(IDS.consumidorFinal);
    expect((await verify(r.invoice.id))!.loyalty).toBeNull();
    const r2 = await buy(undefined); // sin cliente = Consumidor final
    expect((await verify(r2.invoice.id))!.loyalty).toBeNull();
  });

  it("programa desactivado: no hay bloque de puntos", async () => {
    await db.insert(settings).values({ key: "loyalty_enabled", value: "0" });
    const r = await buy(IDS.cliente);
    expect((await verify(r.invoice.id))!.loyalty).toBeNull();
  });

  it("respeta loyalty_every configurado", async () => {
    await db.insert(settings).values({ key: "loyalty_every", value: "5" });
    const r = await buy(IDS.cliente);
    expect((await verify(r.invoice.id))!.loyalty).toEqual({ cycle: 1, every: 5, rewardAvailable: false });
  });

  it("nunca expone PII: ni nombre, cédula, cajero, ítems, motivo ni ids", async () => {
    const r = await buy(IDS.cliente);
    await db.update(invoices).set({ voidReason: "x" }).where(eq(invoices.id, r.invoice.id)); // no cambia el estado
    const json = JSON.stringify(await verify(r.invoice.id));
    for (const pii of ["Cliente de prueba", "1000000001", "Cajero", "caja@test.ec", "Cono", r.sale.id, r.invoice.id, IDS.cliente, IDS.cashier]) {
      expect(json).not.toContain(pii);
    }
    expect(Object.keys(JSON.parse(json)).sort()).toEqual(
      ["createdAt", "loyalty", "numberLabel", "paymentMethods", "status", "totalCents", "voidedAt"],
    );
  });
});
