import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { products, promotions, saleItems } from "@/lib/db/schema";
import { DomainError } from "@/lib/domain/errors";
import {
  createPromotion,
  deletePromotion,
  getPromotion,
  listPromotions,
  promotionStatus,
  setPromotionActive,
  updatePromotion,
} from "./promotions";
import { queryLivePromotions } from "./public-site";
import { createSale } from "./sales";
import { createTestDb, IDS, resetFixtures } from "./test-fixtures";

const NOW = 1_800_000_000_000;
const DAY = 86_400_000;

let db: Db;
let cleanup: () => void;
beforeAll(async () => {
  const t = await createTestDb();
  db = t.db;
  cleanup = t.cleanup;
});
afterAll(() => cleanup());
beforeEach(() => resetFixtures(db));

const deps = () => ({ db, now: () => NOW });
const base = {
  name: "Mitad de cono",
  description: "",
  kind: "percent" as const,
  value: 20,
  scope: "product" as const,
  productId: IDS.cono,
  active: true,
  showOnSite: true,
};
const cash = (receivedCents: number) => ({ method: "efectivo" as const, receivedCents });
async function sell(now: number, productId: string = IDS.cono, qty = 1) {
  const r = await createSale(
    { db, now: () => now },
    { cashierId: IDS.cashier, lines: [{ productId, qty }], payment: cash(100_000) },
  );
  if (!r.ok) throw new Error("venta rechazada");
  return r;
}
const rejects = (p: Promise<unknown>, code?: string) =>
  expect(p).rejects.toSatisfy((e: unknown) => e instanceof DomainError && (code ? e.code === code : true));

describe("estados", () => {
  const p = { startsAt: NOW - DAY, endsAt: NOW + DAY, active: true };
  it("vigente / programada / vencida / inactiva, extremos inclusivos", () => {
    expect(promotionStatus(p, NOW)).toBe("vigente");
    expect(promotionStatus({ ...p, endsAt: NOW }, NOW)).toBe("vigente");
    expect(promotionStatus({ ...p, startsAt: NOW }, NOW)).toBe("vigente");
    expect(promotionStatus({ ...p, startsAt: NOW + 1 }, NOW)).toBe("programada");
    expect(promotionStatus({ ...p, endsAt: NOW - 1 }, NOW)).toBe("vencida");
    expect(promotionStatus({ ...p, active: false }, NOW)).toBe("inactiva");
    expect(promotionStatus({ active: true, startsAt: null, endsAt: null }, NOW)).toBe("vigente");
  });
});

describe("crear / editar / listar", () => {
  it("crea con alcance y nombre resuelto, y lista con estado", async () => {
    const a = await createPromotion(deps(), { ...base, name: "  Cono   feliz " });
    const b = await createPromotion(deps(), { ...base, scope: "category", categoryId: IDS.catHelados, productId: IDS.cono, startsAt: NOW + DAY });
    const c = await createPromotion(deps(), { ...base, scope: "all", kind: "fixed", value: 50, active: false });
    expect(a.name).toBe("Cono feliz");
    expect(a.scopeName).toBe("Cono");
    expect(a.status).toBe("vigente");
    expect(b.scopeName).toBe("Helados");
    expect(b.productId).toBeNull(); // id no usado por el alcance
    expect(b.status).toBe("programada");
    expect(c.scopeName).toBeNull();
    expect(c.status).toBe("inactiva");
    const list = await listPromotions(deps());
    expect(list.map((x) => x.id).sort()).toEqual([a.id, b.id, c.id].sort());
    expect(list.every((x) => x.used === false)).toBe(true);
  });

  it("acepta porcentaje con 2 decimales y lo guarda tal cual", async () => {
    const p = await createPromotion(deps(), { ...base, value: 12.5 });
    expect(p.value).toBe(12.5);
    expect((await createPromotion(deps(), { ...base, value: 100 })).value).toBe(100);
  });

  it("edita todos los campos y desactiva/activa", async () => {
    const p = await createPromotion(deps(), base);
    const e = await updatePromotion(deps(), p.id, { ...base, name: "Otra", kind: "fixed", value: 25, scope: "all", showOnSite: false, endsAt: NOW + DAY });
    expect(e).toMatchObject({ name: "Otra", kind: "fixed", value: 25, scope: "all", productId: null, showOnSite: false, endsAt: NOW + DAY });
    expect((await setPromotionActive(deps(), p.id, false)).status).toBe("inactiva");
    expect((await setPromotionActive(deps(), p.id, true)).status).toBe("vigente");
    await rejects(updatePromotion(deps(), "nope", base), "PROMOCION_NO_ENCONTRADA");
    await rejects(setPromotionActive(deps(), "nope", true), "PROMOCION_NO_ENCONTRADA");
  });

  it("editar una promo cuyo producto quedó inactivo no se bloquea si el alcance no cambia", async () => {
    const p = await createPromotion(deps(), base);
    await db.update(products).set({ active: false }).where(eq(products.id, IDS.cono));
    await expect(updatePromotion(deps(), p.id, { ...base, name: "Renombrada" })).resolves.toMatchObject({ name: "Renombrada" });
    await rejects(updatePromotion(deps(), p.id, { ...base, productId: IDS.viejo }), "PRODUCTO_INACTIVO");
  });
});

describe("validaciones", () => {
  const cases: [string, Record<string, unknown>, string?][] = [
    ["nombre vacío", { name: "  " }],
    ["nombre de 1 letra", { name: "a" }],
    ["tipo inválido", { kind: "otro" }],
    ["porcentaje 0", { value: 0 }],
    ["porcentaje > 100", { value: 100.01 }],
    ["porcentaje con 3 decimales", { value: 10.123 }],
    ["porcentaje negativo", { value: -5 }],
    ["valor NaN", { value: Number.NaN }],
    ["fijo 0", { kind: "fixed", value: 0 }],
    ["fijo con decimales", { kind: "fixed", value: 10.5 }],
    ["fijo enorme", { kind: "fixed", value: 100_000_01 }],
    ["alcance producto sin producto", { productId: null }],
    ["alcance categoría sin categoría", { scope: "category", categoryId: null }],
    ["alcance inválido", { scope: "tienda" }],
    ["inicio > fin", { startsAt: NOW + DAY, endsAt: NOW }],
    ["imagen http", { imageUrl: "http://x.test/a.webp" }],
    ["imagen de otro host", { imageUrl: "https://evil.example/a.webp" }],
    ["descripción larga", { description: "x".repeat(301) }],
  ];
  it.each(cases)("rechaza %s", async (_n, patch) => {
    await rejects(createPromotion(deps(), { ...base, ...patch }), "DATOS_INVALIDOS");
    expect(await db.select().from(promotions)).toHaveLength(0);
  });
  it("acepta inicio = fin y fechas nulas (sin límite)", async () => {
    await createPromotion(deps(), { ...base, startsAt: NOW, endsAt: NOW });
    await createPromotion(deps(), { ...base, startsAt: null, endsAt: null });
  });
  it("producto/categoría inexistente o producto inactivo", async () => {
    await rejects(createPromotion(deps(), { ...base, productId: "x" }), "PRODUCTO_NO_ENCONTRADO");
    await rejects(createPromotion(deps(), { ...base, productId: IDS.viejo }), "PRODUCTO_INACTIVO");
    await rejects(createPromotion(deps(), { ...base, scope: "category", categoryId: "x" }), "CATEGORIA_NO_ENCONTRADA");
    await rejects(createPromotion(deps(), "basura"), "DATOS_INVALIDOS");
  });
});

describe("borrado protegido", () => {
  it("borra una promo nunca usada", async () => {
    const p = await createPromotion(deps(), base);
    await expect(deletePromotion(deps(), p.id)).resolves.toEqual({ name: base.name });
    expect(await db.select().from(promotions)).toHaveLength(0);
    await rejects(deletePromotion(deps(), p.id), "PROMOCION_NO_ENCONTRADA");
  });
  it("si se usó en una venta no se borra: solo se desactiva", async () => {
    const p = await createPromotion(deps(), base);
    await sell(NOW);
    expect((await getPromotion(deps(), p.id)).used).toBe(true);
    await rejects(deletePromotion(deps(), p.id), "PROMOCION_USADA");
    expect(await db.select().from(promotions)).toHaveLength(1);
    expect((await setPromotionActive(deps(), p.id, false)).status).toBe("inactiva");
  });
});

describe("efecto en el POS (createSale)", () => {
  it("una promo vigente descuenta la venta real y queda en sale_items.promotion_id", async () => {
    const p = await createPromotion(deps(), { ...base, value: 25 }); // Cono 200 c → -50
    const r = await sell(NOW, IDS.cono, 2); // subtotal 400, desc 100
    expect(r.totals.discountCents).toBe(100);
    expect(r.totals.baseCents).toBe(300);
    const [item] = await db.select().from(saleItems).where(eq(saleItems.saleId, r.sale.id));
    expect(item.promotionId).toBe(p.id);
  });

  it("descuento fijo por unidad y alcance categoría / todo el menú", async () => {
    await createPromotion(deps(), { ...base, kind: "fixed", value: 30, scope: "category", categoryId: IDS.catHelados, productId: null });
    expect((await sell(NOW, IDS.copa, 2)).totals.discountCents).toBe(60);
    expect((await sell(NOW, IDS.agua)).totals.discountCents).toBe(0); // otra categoría
    await createPromotion(deps(), { ...base, kind: "percent", value: 50, scope: "all", productId: null });
    expect((await sell(NOW, IDS.agua)).totals.discountCents).toBe(50);
  });

  it("desactivada, vencida o futura no aplican", async () => {
    await createPromotion(deps(), { ...base, active: false });
    await createPromotion(deps(), { ...base, endsAt: NOW - 1 });
    await createPromotion(deps(), { ...base, startsAt: NOW + 1 });
    const r = await sell(NOW);
    expect(r.totals.discountCents).toBe(0);
    const [item] = await db.select().from(saleItems).where(eq(saleItems.saleId, r.sale.id));
    expect(item.promotionId).toBeNull();
  });

  it("activar/desactivar y la vigencia cambian el efecto de inmediato (extremos inclusivos)", async () => {
    const p = await createPromotion(deps(), { ...base, startsAt: NOW, endsAt: NOW });
    expect((await sell(NOW)).totals.discountCents).toBeGreaterThan(0);
    expect((await sell(NOW + 1)).totals.discountCents).toBe(0);
    await updatePromotion(deps(), p.id, { ...base, startsAt: null, endsAt: null });
    expect((await sell(NOW + 1)).totals.discountCents).toBeGreaterThan(0);
    await setPromotionActive(deps(), p.id, false);
    expect((await sell(NOW + 1)).totals.discountCents).toBe(0);
  });
});

describe("efecto en el sitio público", () => {
  it("aparece según show_on_site, estado y vigencia, y desaparece al desactivar o borrar", async () => {
    const shown = await createPromotion(deps(), { ...base, name: "Visible" });
    await createPromotion(deps(), { ...base, name: "Oculta", showOnSite: false });
    await createPromotion(deps(), { ...base, name: "Vencida", endsAt: NOW - 1 });
    await createPromotion(deps(), { ...base, name: "Futura", startsAt: NOW + 1 });
    await createPromotion(deps(), { ...base, name: "Apagada", active: false });
    expect((await queryLivePromotions(db, NOW)).map((p) => p.name)).toEqual(["Visible"]);
    expect((await queryLivePromotions(db, NOW + DAY)).map((p) => p.name).sort()).toEqual(["Futura", "Visible"]);
    await updatePromotion(deps(), shown.id, { ...base, name: "Visible", showOnSite: false });
    expect(await queryLivePromotions(db, NOW)).toHaveLength(0);
    await updatePromotion(deps(), shown.id, { ...base, name: "Visible", showOnSite: true });
    await setPromotionActive(deps(), shown.id, false);
    expect(await queryLivePromotions(db, NOW)).toHaveLength(0);
    await setPromotionActive(deps(), shown.id, true);
    await deletePromotion(deps(), shown.id);
    expect(await queryLivePromotions(db, NOW)).toHaveLength(0);
  });
});
