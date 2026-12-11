import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { categories, products, promotions, settings } from "@/lib/db/schema";
import { queryLivePromotions, queryMenu, querySettings } from "./public-site";
import { createTestDb, resetFixtures } from "./test-fixtures";

const NOW = 1_800_000_000_000;
const DAY = 86_400_000;

let t: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  t = await createTestDb();
});
afterAll(() => t.cleanup());
beforeEach(async () => {
  await resetFixtures(t.db);
});

describe("querySettings", () => {
  it("expone solo claves públicas y aplica valores por defecto", async () => {
    await t.db.insert(settings).values([
      { key: "business_name", value: "Rosi" },
      { key: "phone", value: " 123 " },
    ]);
    const s = await querySettings(t.db);
    expect(s.businessName).toBe("Rosi");
    expect(s.phone).toBe("123");
    expect(s.since).toBe("1988");
    expect(Object.keys(s)).not.toContain("ivaBps");
    expect(JSON.stringify(s)).not.toContain("0000");
  });
});

describe("querySettings: programa de puntos", () => {
  it("por defecto activado con N = 10; lee N y el interruptor; nunca expone el tope", async () => {
    expect(await querySettings(t.db)).toMatchObject({ loyaltyEnabled: true, loyaltyEvery: 10 });
    await t.db.insert(settings).values([
      { key: "loyalty_every", value: "8" },
      { key: "loyalty_enabled", value: "0" },
      { key: "loyalty_reward_cap_cents", value: "450" },
    ]);
    const s = await querySettings(t.db);
    expect(s).toMatchObject({ loyaltyEnabled: false, loyaltyEvery: 8 });
    expect(Object.keys(s).join(",")).not.toMatch(/cap/i);
  });

  it("un N corrupto cae al defecto", async () => {
    await t.db.insert(settings).values({ key: "loyalty_every", value: "mil" });
    expect((await querySettings(t.db)).loyaltyEvery).toBe(10);
  });
});

describe("queryMenu", () => {
  it("solo productos activos, omite categorías vacías y respeta el orden", async () => {
    await t.db.insert(categories).values({ id: "c-vacia", name: "Vacía", kind: "otro", sort: 0 });
    await t.db.insert(categories).values({ id: "c-a", name: "A primero", kind: "otro", sort: -5 });
    await t.db.insert(products).values([
      { id: "p-z", categoryId: "c-a", name: "Zeta", priceCents: 100, sort: 1 },
      { id: "p-b", categoryId: "c-a", name: "Beta", priceCents: 100, sort: 1 },
      { id: "p-a", categoryId: "c-a", name: "Alfa", priceCents: 100, sort: 0 },
    ]);
    const menu = await queryMenu(t.db);
    expect(menu[0].name).toBe("A primero");
    expect(menu[0].products.map((p) => p.name)).toEqual(["Alfa", "Beta", "Zeta"]);
    const all = menu.flatMap((c) => c.products.map((p) => p.name));
    expect(all).not.toContain("Descontinuado");
    expect(menu.map((c) => c.name)).not.toContain("Vacía");
    expect(menu.find((c) => c.name === "Helados")?.products.map((p) => p.name)).toEqual(["Cono", "Copa"]);
  });
});

describe("queryLivePromotions", () => {
  const base = { kind: "percent" as const, value: 10, scope: "all" as const, active: true, showOnSite: true };
  it("muestra solo vigentes, activas y marcadas para el sitio", async () => {
    await t.db.insert(promotions).values([
      { ...base, id: "ok", name: "Vigente", startsAt: NOW - DAY, endsAt: NOW + DAY },
      { ...base, id: "open", name: "Sin fechas" },
      { ...base, id: "edge", name: "Extremo", endsAt: NOW },
      { ...base, id: "old", name: "Vencida", endsAt: NOW - 1 },
      { ...base, id: "future", name: "Futura", startsAt: NOW + 1 },
      { ...base, id: "off", name: "Inactiva", active: false },
      { ...base, id: "hidden", name: "Oculta", showOnSite: false },
    ]);
    const names = (await queryLivePromotions(t.db, NOW)).map((p) => p.name).sort();
    expect(names).toEqual(["Extremo", "Sin fechas", "Vigente"]);
  });

  it("incluye nombres de producto/categoría y oculta promos de producto inactivo", async () => {
    await t.db.insert(promotions).values([
      { ...base, id: "p1", name: "Del cono", scope: "product", productId: "p-cono" },
      { ...base, id: "p2", name: "Del viejo", scope: "product", productId: "p-viejo" },
      { ...base, id: "p3", name: "De helados", scope: "category", categoryId: "c-helados" },
    ]);
    const res = await queryLivePromotions(t.db, NOW);
    expect(res.map((p) => p.name).sort()).toEqual(["De helados", "Del cono"]);
    expect(res.find((p) => p.id === "p1")?.productName).toBe("Cono");
    expect(res.find((p) => p.id === "p3")?.categoryName).toBe("Helados");
  });
});
