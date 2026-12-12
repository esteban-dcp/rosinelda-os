/**
 * Humo del historial demo de ventas (scripts/demo-sales.ts): se siembra el catálogo real con scripts/seed.ts
 * en una BD libSQL temporal y se genera el historial con el reloj inyectado. Archivo aparte (BD propia, lento).
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate } from "drizzle-orm/libsql/migrator";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "@/lib/db/client";
import { initialStockAt } from "../../../scripts/backdate";
import { countSales, DemoSalesError, generateDemoSales, type DemoSummary } from "../../../scripts/demo-sales";
import { dayRangeGuayaquil, getDashboard } from "./dashboard";
import { runIntegrityChecks } from "./integrity";
import { getReorderSuggestions } from "./inventory";
import { getPosCatalog } from "./pos-catalog";
import { listKitchenOrders } from "./kitchen";
import { getLoyaltyStatus } from "./loyalty";

// Viernes 11-dic-2026 17:30 en Guayaquil (UTC-5).
const NOW = Date.UTC(2026, 11, 11, 22, 30);

let dir: string;
const handles: { db: Db; close: () => void }[] = [];
let a: { db: Db; summary: DemoSummary };
let b: { db: Db; summary: DemoSummary };

async function rows(db: Db, query: string) {
  return (await db.all(sql.raw(query))) as Record<string, unknown>[];
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "rosinelda-demo-"));
  const base = join(dir, "base.db");
  const mig = createDb(`file:${base}`);
  await migrate(mig.db, { migrationsFolder: "./drizzle" });
  mig.client.close();
  // Catálogo real: el mismo seed que se usa en producción, contra la BD temporal (nunca la de .env.local).
  // Stock inicial fechado 15 días atrás (respecto del mismo reloj que el generador): historial cronológico.
  execFileSync("node_modules/.bin/tsx", ["scripts/seed.ts", "--backdate-days", "15", "--now-ms", String(NOW)], {
    env: { ...process.env, TURSO_DATABASE_URL: `file:${base}`, TURSO_AUTH_TOKEN: "" },
    stdio: "pipe",
  });
  copyFileSync(base, join(dir, "b.db"));
  const open = (name: string) => {
    const x = createDb(`file:${join(dir, name)}`);
    handles.push({ db: x.db, close: () => x.client.close() });
    return x.db;
  };
  const dbA = open("base.db");
  const dbB = open("b.db");
  a = { db: dbA, summary: await generateDemoSales({ db: dbA, nowMs: NOW }) };
  b = { db: dbB, summary: await generateDemoSales({ db: dbB, nowMs: NOW }) };
}, 180_000);

afterAll(() => {
  for (const h of handles) h.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("historial demo de ventas", () => {
  it("genera ventas reales con pagos, anuladas y rechazos con la distribución pedida", () => {
    const s = a.summary;
    expect(s.sales.completed).toBeGreaterThanOrEqual(120);
    expect(s.sales.completed).toBeLessThanOrEqual(180);
    expect(s.sales.voided).toBe(3);
    expect(s.sales.discountedByManual).toBeGreaterThanOrEqual(3);
    expect(s.sales.discountedByManual).toBeLessThanOrEqual(5);
    expect(s.sales.withPromotion).toBeGreaterThan(0);
    expect(s.rejectedCardAttempts).toBeGreaterThanOrEqual(3);
    const total = s.byPayment.efectivo.count + s.byPayment.tarjeta.count + s.byPayment.transferencia.count;
    expect(total).toBe(s.sales.completed);
    expect(s.byPayment.efectivo.count / total).toBeGreaterThan(0.45);
    expect(s.byPayment.efectivo.count / total).toBeLessThan(0.65);
    expect(s.byPayment.transferencia.count).toBeGreaterThan(0);
    expect(s.sales.avgTicketCents).toBeGreaterThan(300);
    expect(s.sales.avgTicketCents).toBeLessThan(2000);
    // Guanábana con mora y Maracuyá arriba.
    expect(s.topFlavors.slice(0, 2).map((f) => f.name)).toEqual(["Guanábana con mora", "Maracuyá"]);
  });

  it("fechas coherentes: 9:00–19:00 de Guayaquil y venta, pago, factura, ítems y movimientos con el mismo instante", async () => {
    const [hours] = await rows(a.db, `SELECT min(((created_at - 18000000) / 3600000) % 24) AS lo, max(((created_at - 18000000) / 3600000) % 24) AS hi FROM sales`);
    expect(Number(hours.lo)).toBeGreaterThanOrEqual(9);
    expect(Number(hours.hi)).toBeLessThan(19);
    const bad = await rows(
      a.db,
      `SELECT
         (SELECT count(*) FROM invoices i JOIN sales s ON s.id = i.sale_id WHERE i.created_at <> s.created_at) AS inv,
         (SELECT count(*) FROM payment_attempts p JOIN sales s ON s.id = p.sale_id WHERE p.created_at <> s.created_at) AS pay,
         (SELECT count(*) FROM sale_items i JOIN sales s ON s.id = i.sale_id WHERE i.created_at <> s.created_at) AS items,
         (SELECT count(*) FROM stock_movements m JOIN sales s ON s.id = m.ref_id WHERE m.ref_type = 'sale' AND m.type = 'venta' AND m.created_at <> s.created_at) AS mov,
         (SELECT count(*) FROM sales WHERE created_at > ${NOW}) AS future`,
    );
    expect(Object.values(bad[0]).map(Number)).toEqual([0, 0, 0, 0, 0]);
    const [rejected] = await rows(a.db, `SELECT count(*) AS c FROM payment_attempts WHERE sale_id IS NULL AND status = 'rechazado' AND reference = '0000' AND method = 'tarjeta'`);
    expect(Number(rejected.c)).toBe(a.summary.rejectedCardAttempts);
  });

  it("la integridad pasa sus 10 reglas", async () => {
    const report = await runIntegrityChecks({ db: a.db });
    expect(report.checks).toHaveLength(10);
    expect(report.checks.filter((c) => !c.ok)).toEqual([]);
    expect(report.ok).toBe(true);
  });

  it("clientes de prueba con el progreso de fidelidad esperado", async () => {
    const by = new Map(a.summary.customers.map((c) => [c.name.split(" (")[0], c]));
    expect(by.get("Camila Andrade")).toMatchObject({ purchases: 9, cycle: 9, available: 0, redeemed: 0 });
    expect(by.get("Mateo Cevallos")).toMatchObject({ purchases: 10, available: 1, redeemed: 0 });
    expect(by.get("Valentina Morales")).toMatchObject({ purchases: 12, redeemed: 1, available: 0, cycle: 2 });
    expect(by.get("Sebastián Torres")).toMatchObject({ purchases: 3, cycle: 3 });
    expect(by.get("Daniela Pazmiño")).toMatchObject({ purchases: 6, cycle: 6 });
    // Mismo resultado por el servicio de producción, no solo por el resumen.
    const [mateo] = await rows(a.db, `SELECT id FROM customers WHERE doc_number = '1000000102'`);
    expect(await getLoyaltyStatus({ db: a.db }, String(mateo.id))).toMatchObject({ purchases: 10, available: 1 });
  });

  it("insumos bajo el mínimo (Café, Fresas, Maracuyá), Palitos agotado, reposición sugerida y 3 pedidos en cocina", async () => {
    const low = a.summary.lowSupplies.filter((s) => s.stockQty > 0 && s.stockQty < s.minQty);
    expect(low.map((s) => s.name).sort()).toEqual(["Café", "Fresas", "Maracuyá"]);
    expect(a.summary.lowSupplies.filter((s) => s.stockQty === 0).map((s) => s.name)).toEqual(["Palitos"]);
    const reorder = await getReorderSuggestions({ db: a.db }, NOW);
    for (const l of a.summary.lowSupplies) expect(reorder.map((r) => r.name)).toContain(l.name);

    const board = await listKitchenOrders({ db: a.db, now: () => NOW });
    expect(board.enPreparacion).toHaveLength(2);
    expect(board.listas).toHaveLength(1);
    expect(a.summary.kitchen).toMatchObject({ en_preparacion: 2, lista: 1 });
    expect(a.summary.kitchen.entregada).toBe(a.summary.sales.completed - 3);
  });

  it("Palitos queda en 0 por un conteo físico real y 'Helados de palo' no se puede vender en el POS", async () => {
    const [p] = await rows(a.db, `SELECT id, stock_qty FROM supplies WHERE name = 'Palitos'`);
    expect(Number(p.stock_qty)).toBe(0);
    const [adj] = await rows(
      a.db,
      `SELECT type, qty, note FROM stock_movements WHERE supply_id = '${p.id}' AND type = 'ajuste' AND note LIKE 'Conteo físico: se acabaron los palitos%'`,
    );
    expect(adj).toBeDefined();
    expect(Number(adj.qty)).toBeLessThan(0);
    const catalog = await getPosCatalog({ db: a.db, now: () => NOW });
    const palo = catalog.categories.flatMap((c) => c.products).find((x) => x.name === "Helados de palo");
    expect(palo?.sellableUnits).toBe(0);
  });

  it("--backdate-days: el Stock inicial es anterior al periodo y el historial de cada insumo es cronológico", async () => {
    const periodStart = dayRangeGuayaquil(NOW - 13 * 86_400_000).from;
    const [init] = await rows(a.db, `SELECT min(created_at) AS lo, max(created_at) AS hi, count(*) AS c FROM stock_movements WHERE note = 'Stock inicial'`);
    expect(Number(init.c)).toBe(27);
    expect(Number(init.hi)).toBe(Number(init.lo)); // un solo instante
    expect(initialStockAt(NOW, 15)).toBe(Number(init.lo));
    expect(Number(init.hi)).toBeLessThan(periodStart);
    // Ningún otro movimiento precede al Stock inicial del mismo insumo.
    const [early] = await rows(
      a.db,
      `SELECT count(*) AS c FROM stock_movements m
       WHERE m.note <> 'Stock inicial' AND m.created_at < (SELECT i.created_at FROM stock_movements i WHERE i.supply_id = m.supply_id AND i.note = 'Stock inicial')`,
    );
    expect(Number(early.c)).toBe(0);
  });

  it("el tablero es consistente y el Helado del día es el sabor ganador", async () => {
    const range = { from: dayRangeGuayaquil(NOW - 13 * 86_400_000).from, to: NOW + 1 };
    const dash = await getDashboard({ db: a.db, now: () => NOW }, range);
    expect(dash.consistent).toBe(true);
    expect(dash.sales.count).toBe(a.summary.sales.completed);
    expect(dash.sales.totalCents).toBe(a.summary.sales.totalCents);
    expect(dash.voided.count).toBe(3);
    expect(dash.iceCreamOfTheDay?.name).toBe("Guanábana con mora");
    expect(dash.byFlavor[0].name).toBe("Guanábana con mora");
  });

  it("es determinista: dos corridas con la misma semilla dan los mismos totales", () => {
    expect(b.summary).toEqual(a.summary);
  });

  it("aborta si ya hay ventas (sin --force) y no escribe nada", async () => {
    const before = await countSales(a.db);
    await expect(generateDemoSales({ db: a.db, nowMs: NOW })).rejects.toBeInstanceOf(DemoSalesError);
    await expect(generateDemoSales({ db: a.db, nowMs: NOW })).rejects.toThrow(/--force/);
    expect(await countSales(a.db)).toBe(before);
  });
});
