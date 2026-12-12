import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { categories, products, promotions } from "@/lib/db/schema";
import { createTestDb, resetFixtures } from "@/lib/services/test-fixtures";
import { healthResponse, menuResponse, promotionsResponse } from "./public-api";
import pkg from "../../../package.json";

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

describe("GET /api/health", () => {
  it("200 con versión, hora y BD ok; sin caché ni datos sensibles", async () => {
    const res = await healthResponse(t.db, NOW);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body).toMatchObject({ status: "ok", version: pkg.version, time: new Date(NOW).toISOString(), db: { ok: true } });
    expect(Object.keys(body).sort()).toEqual(["db", "status", "time", "version"]);
  });

  it("503 si la BD falla, sin filtrar el error", async () => {
    const broken = { run: () => Promise.reject(new Error("secreto: libsql://x?authToken=abc")) } as never;
    const res = await healthResponse(broken, NOW);
    expect(res.status).toBe(503);
    const text = await res.text();
    expect(JSON.parse(text)).toMatchObject({ status: "error", db: { ok: false } });
    expect(text).not.toContain("secreto");
  });

  it("503 si la BD no responde a tiempo", async () => {
    const hung = { run: () => new Promise(() => {}) } as never;
    const res = await healthResponse(hung, NOW, 20);
    expect(res.status).toBe(503);
  });
});

describe("GET /api/health: caché en memoria", () => {
  const counting = (fail = false) => {
    const db = { calls: 0, run() { this.calls++; return fail ? Promise.reject(new Error("x")) : Promise.resolve(); } };
    return db;
  };

  it("un ping ok se reutiliza 5 s con la misma respuesta y la hora actual", async () => {
    const db = counting();
    const a = await (await healthResponse(db as never, NOW)).json();
    const res = await healthResponse(db as never, NOW + 4999);
    const b = await res.json();
    expect(db.calls).toBe(1);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(b).toMatchObject({ status: "ok", db: { ok: true, latencyMs: a.db.latencyMs }, time: new Date(NOW + 4999).toISOString() });
    await healthResponse(db as never, NOW + 5000);
    expect(db.calls).toBe(2);
  });

  it("un fallo se cachea como máximo 1 s", async () => {
    const db = counting(true);
    expect((await healthResponse(db as never, NOW)).status).toBe(503);
    expect((await healthResponse(db as never, NOW + 999)).status).toBe(503);
    expect(db.calls).toBe(1);
    await healthResponse(db as never, NOW + 1000);
    expect(db.calls).toBe(2);
  });
});

describe("GET /api/public/menu", () => {
  it("devuelve solo productos activos, en centavos enteros y formateados, con caché pública corta", async () => {
    await t.db.insert(categories).values({ id: "c-vacia", name: "Vacía", kind: "otro", sort: 0 });
    await t.db.insert(products).values({ id: "p-caro", categoryId: "c-otros", name: "Caro", priceCents: 123456 });
    const res = await menuResponse(t.db);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(res.headers.get("cache-control")).toMatch(/s-maxage=\d+/);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    const body = await res.json();
    expect(body.currency).toBe("USD");
    const all = body.categories.flatMap((c: { products: { name: string }[] }) => c.products.map((p) => p.name));
    expect(all).toContain("Cono");
    expect(all).not.toContain("Descontinuado");
    expect(body.categories.map((c: { name: string }) => c.name)).not.toContain("Vacía");
    const cono = body.categories.find((c: { name: string }) => c.name === "Helados").products[0];
    expect(cono).toMatchObject({ id: "p-cono", priceCents: 200, price: "$2,00" });
    const caro = body.categories.flatMap((c: { products: { id: string }[] }) => c.products).find((p: { id: string }) => p.id === "p-caro");
    expect(caro).toMatchObject({ priceCents: 123456, price: "$1.234,56" });
    expect(Number.isInteger(caro.priceCents)).toBe(true);
  });

  it("coincide con queryMenu (misma regla del sitio): menú vacío si no hay productos activos", async () => {
    await t.db.update(products).set({ active: false });
    const body = await (await menuResponse(t.db)).json();
    expect(body.categories).toEqual([]);
  });
});

describe("GET /api/public/promotions", () => {
  const base = { kind: "percent" as const, value: 10, scope: "all" as const, active: true, showOnSite: true };

  it("solo vigentes, activas y mostradas en el sitio; valores formateados", async () => {
    await t.db.insert(promotions).values([
      { ...base, id: "ok", name: "Vigente", startsAt: NOW - DAY, endsAt: NOW + DAY },
      { ...base, id: "fix", name: "Fija", kind: "fixed", value: 150, scope: "product", productId: "p-cono" },
      { ...base, id: "old", name: "Vencida", endsAt: NOW - 1 },
      { ...base, id: "future", name: "Futura", startsAt: NOW + 1 },
      { ...base, id: "off", name: "Inactiva", active: false },
      { ...base, id: "hidden", name: "Oculta", showOnSite: false },
      { ...base, id: "dead", name: "De producto inactivo", scope: "product", productId: "p-viejo" },
    ]);
    const res = await promotionsResponse(t.db, NOW);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toMatch(/s-maxage=\d+/);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    const body = await res.json();
    const byName = Object.fromEntries(body.promotions.map((p: { name: string }) => [p.name, p]));
    expect(Object.keys(byName).sort()).toEqual(["Fija", "Vigente"]);
    expect(byName.Vigente).toMatchObject({ kind: "percent", value: 10, valueLabel: "10 %", endsAt: new Date(NOW + DAY).toISOString() });
    expect(byName.Fija).toMatchObject({ kind: "fixed", value: 150, valueLabel: "$1,50", productName: "Cono", endsAt: null });
  });
});
