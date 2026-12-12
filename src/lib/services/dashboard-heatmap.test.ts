import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { paymentAttempts, sales } from "@/lib/db/schema";
import { dayRangeGuayaquil, getDashboard, getSalesHeatmap, getWeekdayComparison, HEATMAP_HOURS, variation } from "./dashboard";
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
// Miércoles 11 de marzo de 2026, 15:00 en Guayaquil.
const NOW = at("2026-03-11T15:00:00");

let n = 0;
/** Venta con su pago aprobado (para que el tablero siga cuadrando). */
async function sale(when: string, totalCents: number, status: "completada" | "anulada" = "completada") {
  const id = `s-${++n}`;
  const createdAt = at(when);
  await db.insert(sales).values({
    id, cashierId: IDS.cashier, customerId: IDS.consumidorFinal, status, subtotalCents: totalCents, taxCents: 0, totalCents, ivaBps: 1500, createdAt,
  });
  await db.insert(paymentAttempts).values({
    id: `pa-${id}`, saleId: id, cashierId: IDS.cashier, method: "efectivo", amountCents: totalCents, status: "aprobado", createdAt,
  });
}

beforeEach(async () => {
  await resetFixtures(db);
  n = 0;
});

/**
 * Oráculo SQL independiente: día de la semana y hora con strftime de SQLite sobre el instante
 * desplazado a Guayaquil (no reutiliza la aritmética entera del servicio). %w: 0 = domingo.
 */
async function oracle(from: number, to: number) {
  const rows = await db.all<{ w: number; h: number; c: number; t: number }>(sql.raw(`
    SELECT (CAST(strftime('%w', (created_at - 18000000) / 1000, 'unixepoch') AS INTEGER) + 6) % 7 AS w,
           CAST(strftime('%H', (created_at - 18000000) / 1000, 'unixepoch') AS INTEGER) AS h,
           COUNT(*) AS c, SUM(total_cents) AS t
      FROM sales
     WHERE status = 'completada' AND created_at >= ${from} AND created_at < ${to}
     GROUP BY w, h`));
  return rows.map((r) => ({ w: Number(r.w), h: Number(r.h), c: Number(r.c), t: Number(r.t) }));
}

describe("getSalesHeatmap", () => {
  it("agrupa por día de la semana × hora de Guayaquil los últimos 14 días, sin anuladas, igual que el oráculo", async () => {
    await sale("2026-03-11T09:00:00", 500); // miércoles (hoy) 9 h
    await sale("2026-03-11T09:59:59", 300); // miércoles 9 h
    await sale("2026-03-04T09:30:00", 200); // miércoles de la semana pasada 9 h: misma celda
    await sale("2026-03-09T19:59:59", 700); // lunes 19 h (última columna)
    await sale("2026-03-08T12:00:00", 400); // domingo 12 h
    await sale("2026-02-26T00:00:00", 100); // jueves, primer instante del rango (14 días con hoy): entra pero fuera de horario
    await sale("2026-02-25T23:59:59", 999); // un segundo antes: fuera del rango
    await sale("2026-03-10T10:00:00", 800, "anulada"); // anulada: no cuenta
    await sale("2026-03-10T20:00:00", 650); // martes 20 h: dentro del rango, fuera del horario dibujado
    await sale("2026-03-12T00:00:00", 900); // mañana: fuera

    const h = await getSalesHeatmap({ db }, NOW);
    const today = dayRangeGuayaquil(NOW);
    expect(h.range).toEqual({ from: today.from - 13 * 86_400_000, to: today.to });
    expect(h.rows.map((r) => r.label)).toEqual(["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"]);
    expect(h.rows.every((r) => r.cells.length === HEATMAP_HOURS.length)).toBe(true);

    const cell = (w: number, hr: number) => h.rows[w]!.cells.find((c) => c.hour === hr)!;
    expect(cell(2, 9)).toEqual({ weekday: 2, hour: 9, count: 3, totalCents: 1000 });
    expect(cell(0, 19)).toMatchObject({ count: 1, totalCents: 700 });
    expect(cell(6, 12)).toMatchObject({ count: 1, totalCents: 400 });
    expect(cell(1, 10).count).toBe(0);
    expect(h.maxCount).toBe(3);
    expect(h.totalCount).toBe(7);
    expect(h.outsideCount).toBe(2);

    // Cada celda coincide con el oráculo; y todo lo del oráculo en horario está en el mapa.
    const o = await oracle(h.range.from, h.range.to);
    for (const r of h.rows)
      for (const c of r.cells) {
        const e = o.find((x) => x.w === c.weekday && x.h === c.hour);
        expect(c, `${r.label} ${c.hour} h`).toMatchObject({ count: e?.c ?? 0, totalCents: e?.t ?? 0 });
      }
    expect(o.reduce((a, x) => a + x.c, 0)).toBe(h.totalCount);
  });

  it("sin ventas: todas las celdas en 0 y maxCount 0", async () => {
    const h = await getSalesHeatmap({ db }, NOW);
    expect(h.maxCount).toBe(0);
    expect(h.totalCount).toBe(0);
    expect(h.rows.flatMap((r) => r.cells).every((c) => c.count === 0 && c.totalCents === 0)).toBe(true);
  });
});

describe("getWeekdayComparison", () => {
  it("hoy hasta ahora vs. el mismo día de la semana pasada hasta la misma hora, sin anuladas", async () => {
    await sale("2026-03-11T08:00:00", 1000);
    await sale("2026-03-11T14:59:00", 500);
    await sale("2026-03-11T15:00:00", 250); // el mismo instante de `now`: cuenta
    await sale("2026-03-11T15:00:01", 9999); // después de ahora (reloj adelantado): no
    await sale("2026-03-11T10:00:00", 700, "anulada");
    await sale("2026-03-04T09:00:00", 600); // miércoles pasado, antes de las 15:00
    await sale("2026-03-04T16:00:00", 4000); // miércoles pasado, después de la misma hora: no
    await sale("2026-03-03T23:59:59", 123); // martes pasado: no

    const c = await getWeekdayComparison({ db }, NOW);
    expect(c.today).toMatchObject({ count: 3, totalCents: 1750, avgTicketCents: 583 });
    expect(c.lastWeek).toMatchObject({ count: 1, totalCents: 600, avgTicketCents: 600 });
    expect(c.lastWeek.from).toBe(c.today.from - 7 * 86_400_000);
    expect(c.lastWeek.to).toBe(c.today.to - 7 * 86_400_000);

    // Oráculo SQL independiente con fechas locales en texto.
    const q = async (day: string, until: string) =>
      (
        await db.all<{ c: number; t: number }>(sql.raw(`
          SELECT COUNT(*) AS c, COALESCE(SUM(total_cents), 0) AS t FROM sales
           WHERE status = 'completada'
             AND strftime('%Y-%m-%d', (created_at - 18000000) / 1000, 'unixepoch') = '${day}'
             AND strftime('%H:%M:%S', (created_at - 18000000) / 1000, 'unixepoch') <= '${until}'`))
      )[0]!;
    const ot = await q("2026-03-11", "15:00:00");
    const ol = await q("2026-03-04", "15:00:00");
    expect([c.today.count, c.today.totalCents]).toEqual([Number(ot.c), Number(ot.t)]);
    expect([c.lastWeek.count, c.lastWeek.totalCents]).toEqual([Number(ol.c), Number(ol.t)]);
  });

  it("el tablero sigue cuadrando con estas ventas", async () => {
    await sale("2026-03-11T10:00:00", 1000);
    await sale("2026-03-11T11:00:00", 700, "anulada");
    const d = await getDashboard({ db, now: () => NOW }, dayRangeGuayaquil(NOW));
    expect(d.consistent).toBe(true);
  });
});

describe("variation", () => {
  it("calcula dirección y % con un decimal", () => {
    expect(variation(150, 100)).toEqual({ dir: "up", pct: 50 });
    expect(variation(50, 100)).toEqual({ dir: "down", pct: -50 });
    expect(variation(100, 100)).toEqual({ dir: "same", pct: 0 });
    expect(variation(1, 3)).toEqual({ dir: "down", pct: -66.7 });
    expect(variation(2, 3)).toEqual({ dir: "down", pct: -33.3 });
  });
  it("sin base no divide por cero", () => {
    expect(variation(5, 0)).toEqual({ dir: "up", pct: null });
    expect(variation(0, 0)).toEqual({ dir: "same", pct: null });
  });
});
