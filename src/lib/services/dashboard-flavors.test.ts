import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { categories, products, saleItems, sales } from "@/lib/db/schema";
import { dayRangeGuayaquil, getDashboard, getFlavorStats, getIceCreamOfTheDay, presetRange } from "./dashboard";
import { queryIceCreamOfTheDay } from "./public-site";
import { createTestDb, IDS, resetFixtures } from "./test-fixtures";

let db: Db;
let cleanup: () => void;
beforeAll(async () => {
  const t = await createTestDb();
  db = t.db;
  cleanup = t.cleanup;
});
afterAll(() => cleanup());

const at = (local: string) => Date.parse(`${local}-05:00`);
const NOW = at("2026-03-11T15:00:00");

let n = 0;
/** Inserta una venta con sus ítems directamente (los importes no importan para las estadísticas de sabor). */
async function sale(when: string, status: "completada" | "anulada", items: [productId: string, qty: number, lineTotalCents: number][]) {
  const id = `s-${++n}`;
  await db.insert(sales).values({
    id, cashierId: IDS.cashier, customerId: IDS.consumidorFinal, status, subtotalCents: 0, taxCents: 0, totalCents: 0, ivaBps: 1500, createdAt: at(when),
  });
  await db.insert(saleItems).values(
    items.map(([productId, qty, lineTotalCents], i) => ({
      id: `${id}-${i}`, saleId: id, productId, name: "snapshot", unitPriceCents: 1, qty, lineTotalCents,
    })),
  );
}

/** Oráculo independiente: lee las tablas completas y agrega en JS (sin reutilizar la consulta del servicio). */
async function oracle(from: number, to: number, opts: { onlyActive?: boolean } = {}) {
  const [cats, prods, ss, items] = await Promise.all([
    db.select().from(categories), db.select().from(products), db.select().from(sales), db.select().from(saleItems),
  ]);
  const acc = new Map<string, { productId: string; name: string; qty: number; revenueCents: number }>();
  for (const it of items) {
    const s = ss.find((x) => x.id === it.saleId)!;
    const p = prods.find((x) => x.id === it.productId)!;
    const c = cats.find((x) => x.id === p.categoryId)!;
    if (c.kind !== "sabor" || s.status !== "completada" || s.createdAt < from || s.createdAt >= to) continue;
    if (opts.onlyActive && !p.active) continue;
    const e = acc.get(p.id) ?? { productId: p.id, name: p.name, qty: 0, revenueCents: 0 };
    e.qty += it.qty;
    e.revenueCents += it.lineTotalCents;
    acc.set(p.id, e);
  }
  return [...acc.values()].sort(
    (a, b) => b.qty - a.qty || b.revenueCents - a.revenueCents || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) || (a.productId < b.productId ? -1 : 1),
  );
}

beforeEach(async () => {
  await resetFixtures(db);
  n = 0;
  await db.insert(categories).values({ id: "c-sab", name: "Sabores", kind: "sabor" });
  await db.insert(products).values([
    { id: "f-mora", categoryId: "c-sab", name: "Mora", priceCents: 100 },
    { id: "f-vainilla", categoryId: "c-sab", name: "Vainilla", priceCents: 100 },
    { id: "f-fresa", categoryId: "c-sab", name: "Fresa", priceCents: 150 },
    { id: "f-coco", categoryId: "c-sab", name: "Coco", priceCents: 100 },
    { id: "f-taxo", categoryId: "c-sab", name: "Taxo", priceCents: 100, active: false },
  ]);
});

/** Escenario con empates, anuladas, bordes de rango y un producto que no es sabor. */
async function scenario() {
  await sale("2026-03-11T10:00:00", "completada", [["f-mora", 3, 300]]);
  await sale("2026-03-05T00:00:00", "completada", [["f-mora", 2, 200]]); // primer instante de "7 días": entra
  await sale("2026-03-04T23:59:59", "completada", [["f-mora", 100, 10_000]]); // un segundo antes: fuera
  await sale("2026-03-10T12:00:00", "completada", [["f-coco", 4, 400], [IDS.cono, 99, 19_800]]); // el cono no es sabor
  await sale("2026-03-10T13:00:00", "anulada", [["f-coco", 10, 1000]]); // anulada: no cuenta
  await sale("2026-03-09T09:00:00", "completada", [["f-fresa", 5, 750], ["f-vainilla", 5, 500], ["f-taxo", 50, 5000]]);
  await sale("2026-03-12T00:00:00", "completada", [["f-coco", 7, 700]]); // `to` es exclusivo: fuera
}

describe("getFlavorStats", () => {
  it("suma qty e ingresos por sabor; excluye anuladas, no-sabores y fuera de rango; empates deterministas", async () => {
    await scenario();
    const r = presetRange("7dias", NOW);
    const stats = await getFlavorStats({ db }, r);
    expect(stats).toEqual([
      { productId: "f-taxo", name: "Taxo", qty: 50, revenueCents: 5000 }, // inactivo: sí aparece en las estadísticas
      { productId: "f-fresa", name: "Fresa", qty: 5, revenueCents: 750 }, // qty 5 = 5 = 5: más ingresos primero
      { productId: "f-mora", name: "Mora", qty: 5, revenueCents: 500 }, // mismo qty e ingresos que Vainilla: por nombre
      { productId: "f-vainilla", name: "Vainilla", qty: 5, revenueCents: 500 },
      { productId: "f-coco", name: "Coco", qty: 4, revenueCents: 400 },
    ]);
    expect(stats).toEqual(await oracle(r.from, r.to));
  });

  it("respeta el rango (hoy) y devuelve vacío si no hay ventas", async () => {
    await scenario();
    const hoy = dayRangeGuayaquil("2026-03-11");
    expect(await getFlavorStats({ db }, hoy)).toEqual([{ productId: "f-mora", name: "Mora", qty: 3, revenueCents: 300 }]);
    expect(await getFlavorStats({ db }, hoy)).toEqual(await oracle(hoy.from, hoy.to));
    expect(await getFlavorStats({ db }, dayRangeGuayaquil("2026-01-01"))).toEqual([]);
  });

  it("coincide con el oráculo en rangos arbitrarios", async () => {
    await scenario();
    for (const [a, b] of [["2026-03-01", "2026-03-31"], ["2026-03-09", "2026-03-10"], ["2026-03-04", "2026-03-06"]]) {
      const r = { from: dayRangeGuayaquil(a).from, to: dayRangeGuayaquil(b).to };
      expect(await getFlavorStats({ db }, r), `${a}..${b}`).toEqual(await oracle(r.from, r.to));
    }
  });
});

describe("getIceCreamOfTheDay", () => {
  it("el sabor ACTIVO más vendido de los últimos 7 días, con desempate por ingresos", async () => {
    await scenario();
    expect(await getIceCreamOfTheDay({ db }, NOW)).toEqual({ productId: "f-fresa", name: "Fresa", qty: 5 });
    const [o] = await oracle(presetRange("7dias", NOW).from, presetRange("7dias", NOW).to, { onlyActive: true });
    expect(o.productId).toBe("f-fresa");
    expect(await queryIceCreamOfTheDay(db, NOW)).toBe("Fresa");
  });

  it("empate total de qty e ingresos: desempata por nombre", async () => {
    await sale("2026-03-10T10:00:00", "completada", [["f-vainilla", 2, 200], ["f-mora", 2, 200]]);
    expect((await getIceCreamOfTheDay({ db }, NOW))?.name).toBe("Mora");
  });

  it("la ventana se mueve con nowMs: 5 días después solo cuenta lo reciente", async () => {
    await scenario();
    // 16-mar: ventana 10..16 -> solo Coco (4, 10-mar). Las anuladas no cuentan.
    expect((await getIceCreamOfTheDay({ db }, at("2026-03-16T09:00:00")))?.name).toBe("Coco");
    // 20-mar: ventana 14..20 -> sin ventas
    expect(await getIceCreamOfTheDay({ db }, at("2026-03-20T09:00:00"))).toBeNull();
  });

  it("null sin ventas, con solo ventas anuladas o solo de otras categorías", async () => {
    expect(await getIceCreamOfTheDay({ db }, NOW)).toBeNull();
    expect(await queryIceCreamOfTheDay(db, NOW)).toBeNull();
    await sale("2026-03-10T10:00:00", "anulada", [["f-mora", 3, 300]]);
    await sale("2026-03-10T11:00:00", "completada", [[IDS.cono, 3, 600]]);
    expect(await getIceCreamOfTheDay({ db }, NOW)).toBeNull();
  });
});

describe("getDashboard (byFlavor / iceCreamOfTheDay)", () => {
  it("los expone sin alterar el contrato existente", async () => {
    await scenario();
    const range = presetRange("7dias", NOW);
    const d = await getDashboard({ db, now: () => NOW }, range);
    expect(d.byFlavor).toEqual(await getFlavorStats({ db }, range));
    expect(d.iceCreamOfTheDay?.name).toBe("Fresa");
    expect(d.topProducts.length).toBeGreaterThan(0);
    expect(d.sales.count).toBe(4); // las completadas del rango (la anulada y las de fuera no cuentan)
  });

  it("el helado del día no depende del rango elegido", async () => {
    await scenario();
    const d = await getDashboard({ db, now: () => NOW }, dayRangeGuayaquil("2026-03-11"));
    expect(d.byFlavor.map((f) => f.name)).toEqual(["Mora"]);
    expect(d.iceCreamOfTheDay?.name).toBe("Fresa");
  });
});
