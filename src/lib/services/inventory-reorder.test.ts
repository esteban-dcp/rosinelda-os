import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { recipeItems, settings, stockMovements, supplies } from "@/lib/db/schema";
import { getReorderSuggestions, REORDER_STEP } from "./inventory";
import { getSettingsForm, updateSettings } from "./settings";
import { createTestDb, IDS, resetFixtures } from "./test-fixtures";

let db: Db;
let cleanup: () => void;
beforeAll(async () => {
  const t = await createTestDb();
  db = t.db;
  cleanup = t.cleanup;
});
afterAll(() => cleanup());

const DAY = 86_400_000;
const NOW = 1_800_000_000_000;

type Mv = [type: "venta" | "anulacion" | "ingreso" | "ajuste", qty: number, msFromNow: number];
async function supply(id: string, name: string, unit: "g" | "ml" | "u", stockQty: number, minQty: number, moves: Mv[] = []) {
  await db.insert(supplies).values({ id, name, unit, stockQty, minQty });
  if (moves.length) {
    await db.insert(stockMovements).values(moves.map(([type, qty, off], i) => ({ id: `${id}-${i}`, supplyId: id, type, qty, createdAt: NOW + off })));
  }
}

/** Escenario con ventana de 14 días y N = 7 (por defecto). Cálculo manual en cada comentario. */
async function scenario() {
  // Vasos: stock 0, consumo neto 14 (1/día) -> cobertura 0 -> sugerido ceil(7)=7 -> 10 u
  await supply("vasos", "Vasos", "u", 0, 0, [["venta", -14, -DAY]]);
  // Helado: stock 600 mín 100, neto 1400 (100/día) -> cobertura 6,0 < 7; objetivo 700+100; falta 200 -> 500 g
  await supply("helado", "Helado", "g", 600, 100, [["venta", -700, -3 * DAY], ["venta", -700, -10 * DAY]]);
  // Azúcar: stock 100 = mín 100, neto 140 (10/día) -> cobertura 10,0 pero stock <= mínimo; falta 70+100-100 -> 500 g
  await supply("azucar", "Azúcar", "g", 100, 100, [["venta", -140, -2 * DAY]]);
  // Leche: stock 5000, neto 14000 (1000/día) -> cobertura 5,0; falta 7000-5000 = 2000 -> múltiplo exacto: 2000 ml
  await supply("leche", "Leche", "ml", 5000, 0, [["venta", -14_000, -5 * DAY]]);
  // Alfa y Zeta: cobertura 5,0 (empate con Leche); neto 280; falta 140-100 = 40 -> 500 g
  await supply("alfa", "Alfa", "g", 100, 0, [["venta", -280, -DAY]]);
  await supply("zeta", "Zeta", "g", 100, 0, [["venta", -280, -DAY]]);
  // Conos: neto 30-2 = 28 (2/día), stock 20 mín 5 -> cobertura 10,0 y stock > mínimo -> NO entra con N=7
  await supply("conos", "Conos", "u", 20, 5, [["venta", -30, -4 * DAY], ["anulacion", 2, -3 * DAY]]);
  // No entran: sin movimientos; solo ingreso/ajuste; consumo fuera de ventana (borde exacto y futuro); neto negativo
  await supply("nada", "Sin consumo", "g", 0, 0);
  await supply("cafe", "Café", "g", 0, 0, [["ingreso", 100, -DAY], ["ajuste", -100, -DAY]]);
  await supply("hielo", "Hielo", "g", 0, 0, [["venta", -500, -14 * DAY], ["venta", -500, 1]]);
  await supply("nueces", "Nueces", "g", 0, 0, [["venta", -10, -DAY], ["anulacion", 30, -DAY]]);
}

beforeEach(async () => {
  await resetFixtures(db);
  await db.delete(recipeItems);
  await db.delete(stockMovements);
  await db.delete(supplies);
});

const brief = (r: Awaited<ReturnType<typeof getReorderSuggestions>>) => r.map((s) => [s.name, s.coverageDays, s.suggestedQty, s.reason]);

describe("getReorderSuggestions", () => {
  it("N=7 por defecto: filtra, calcula cobertura y cantidad (oráculo manual) y ordena por urgencia", async () => {
    await scenario();
    const r = await getReorderSuggestions({ db }, NOW);
    expect(brief(r)).toEqual([
      ["Vasos", 0, 10, "ambos"],
      ["Alfa", 5, 500, "cobertura"], // 5,0 = 5,0 = 5,0: empate por nombre
      ["Leche", 5, 2000, "cobertura"],
      ["Zeta", 5, 500, "cobertura"],
      ["Helado", 6, 500, "cobertura"],
      ["Azúcar", 10, 500, "minimo"],
    ]);
    expect(r.find((s) => s.name === "Helado")).toMatchObject({
      consumedQty: 1400, dailyQty: 100, stockQty: 600, minQty: 100, targetDays: 7, unit: "g",
    });
  });

  it("la anulación resta del consumo y ingresos/ajustes se ignoran", async () => {
    await scenario();
    const names = (await getReorderSuggestions({ db }, NOW)).map((s) => s.name);
    for (const out of ["Conos", "Sin consumo", "Café", "Hielo", "Nueces"]) expect(names).not.toContain(out);
  });

  it("la ventana es (ahora − 14 d, ahora]: el borde inferior queda fuera y el superior dentro", async () => {
    await supply("edge", "Borde", "u", 0, 0, [["venta", -14, -14 * DAY], ["venta", -7, 0]]);
    const [s] = await getReorderSuggestions({ db }, NOW);
    expect(s).toMatchObject({ name: "Borde", consumedQty: 7, dailyQty: 0.5, suggestedQty: 10 });
    // 1 ms antes entra el consumo del borde
    const [t] = await getReorderSuggestions({ db }, NOW - 1);
    expect(t.consumedQty).toBe(14);
  });

  it("reorder_cover_days cambia la cobertura buscada (14 días): entra Conos y crecen las cantidades", async () => {
    await scenario();
    await db.insert(settings).values({ key: "reorder_cover_days", value: "14" });
    const r = await getReorderSuggestions({ db }, NOW);
    expect(r.every((s) => s.targetDays === 14)).toBe(true);
    // Conos: objetivo ceil(28*14/14)=28 + mín 5 - stock 20 = 13 -> 20 u. Helado: 1400+100-600 = 900 -> 1000 g.
    // Azúcar: 140 + 100 - 100 = 140 -> 500 g; cobertura 10 < 14 y stock = mínimo -> "ambos" (empate con Conos: por nombre).
    expect(brief(r).filter(([n]) => ["Conos", "Helado", "Azúcar"].includes(n as string))).toEqual([
      ["Helado", 6, 1000, "cobertura"],
      ["Azúcar", 10, 500, "ambos"],
      ["Conos", 10, 20, "cobertura"],
    ]);
  });

  it("valores corruptos o fuera de 1–60 en settings caen al 7 por defecto", async () => {
    await scenario();
    for (const bad of ["abc", "0", "61", "7.5", "", "-3"]) {
      await db.delete(settings);
      await db.insert(settings).values({ key: "reorder_cover_days", value: bad });
      const r = await getReorderSuggestions({ db }, NOW);
      expect(r.map((s) => s.targetDays), bad).toEqual(Array(6).fill(7));
    }
  });

  it("el paso de redondeo depende de la unidad", () => {
    expect(REORDER_STEP).toEqual({ g: 500, ml: 500, u: 10 });
  });

  it("sin insumos o sin consumo: lista vacía", async () => {
    expect(await getReorderSuggestions({ db }, NOW)).toEqual([]);
    await supply("quieto", "Quieto", "g", 0, 10);
    expect(await getReorderSuggestions({ db }, NOW)).toEqual([]);
  });
});

describe("reorder_cover_days en ajustes", () => {
  it("por defecto 7; acepta 1–60; rechaza lo demás sin guardar", async () => {
    expect((await getSettingsForm({ db })).reorder_cover_days).toBe("7");
    expect((await updateSettings({ db }, { reorder_cover_days: " 14 " }, IDS.admin)).reorder_cover_days).toBe("14");
    expect((await updateSettings({ db }, { reorder_cover_days: "60" }, IDS.admin)).reorder_cover_days).toBe("60");
    expect((await updateSettings({ db }, { reorder_cover_days: "1" }, IDS.admin)).reorder_cover_days).toBe("1");
    for (const bad of ["0", "61", "7,5", "abc", "", "-1", "100"]) {
      await expect(updateSettings({ db }, { reorder_cover_days: bad }, IDS.admin), bad).rejects.toMatchObject({
        fieldErrors: { reorder_cover_days: expect.any(String) },
      });
    }
    expect((await getSettingsForm({ db })).reorder_cover_days).toBe("1");
  });

  it("un valor corrupto guardado se lee como 7", async () => {
    await db.insert(settings).values({ key: "reorder_cover_days", value: "999" });
    expect((await getSettingsForm({ db })).reorder_cover_days).toBe("7");
  });
});
