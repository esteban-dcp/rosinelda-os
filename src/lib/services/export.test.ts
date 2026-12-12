/** Exportación CSV: filas puras, periodo y servicio de ventas contra libSQL temporal con oráculo SQL independiente. */
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { customers } from "@/lib/db/schema";
import { CSV_BOM } from "@/lib/domain/csv";
import { dayRangeGuayaquil } from "./dashboard";
import {
  exportFileName,
  exportInventoryCsv,
  exportSalesCsv,
  exportShoppingCsv,
  formatLocalDateTime,
  inventoryCsvRows,
  resolveExportRange,
  SALES_HEADER,
  salesCsvRows,
  shoppingCsvRows,
  type SalesExportRow,
} from "./export";
import type { ReorderSuggestion, SupplyRow } from "./inventory";
import { createSale, voidInvoice } from "./sales";
import { createTestDb, IDS, resetFixtures } from "./test-fixtures";

/** Parser RFC 4180 mínimo, independiente del generador. */
function parseCsv(text: string): string[][] {
  const t = text.startsWith(CSV_BOM) ? text.slice(1) : text;
  const out: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  const endCell = () => {
    row.push(cell);
    cell = "";
  };
  const endRow = () => {
    endCell();
    out.push(row);
    row = [];
  };
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"' && t[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") endCell();
    else if (c === "\n") endRow();
    else if (c !== "\r") cell += c;
  }
  if (cell !== "" || row.length) endRow();
  return out;
}
const toCents = (s: string) => Math.round(Number(s) * 100);

describe("resolveExportRange", () => {
  const NOW = Date.UTC(2026, 11, 11, 22, 30); // vie 11-dic-2026 17:30 Guayaquil
  it("por defecto es el periodo del Resumen (hoy)", () => {
    const r = resolveExportRange({}, NOW);
    expect(r).toMatchObject({ ok: true, value: { fromDay: "2026-12-11", toDay: "2026-12-11" } });
  });
  it("acepta el preset del Resumen", () => {
    const r = resolveExportRange({ periodo: "7dias" }, NOW);
    expect(r).toMatchObject({ ok: true, value: { fromDay: "2026-12-05", toDay: "2026-12-11" } });
  });
  it("desde/hasta inclusivos en hora de Guayaquil", () => {
    const r = resolveExportRange({ desde: "2026-12-01", hasta: "2026-12-02" }, NOW);
    expect(r.ok && r.value.range).toEqual({ from: dayRangeGuayaquil("2026-12-01").from, to: dayRangeGuayaquil("2026-12-02").to });
  });
  it.each([
    [{ desde: "2026-12-01" }],
    [{ desde: "2026-12-05", hasta: "2026-12-01" }],
    [{ desde: "2026-02-31", hasta: "2026-03-01" }],
    [{ desde: "hoy", hasta: "mañana" }],
    [{ desde: "2020-01-01", hasta: "2026-12-01" }],
  ])("rechaza %j", (p) => expect(resolveExportRange(p, NOW).ok).toBe(false));
  it("nombre de archivo con la fecha de Guayaquil", () => {
    expect(exportFileName("ventas", NOW)).toBe("rosinelda-ventas-2026-12-11.csv");
    // 03:00 UTC del 12 sigue siendo 11 en Guayaquil
    expect(exportFileName("compras", Date.UTC(2026, 11, 12, 3))).toBe("rosinelda-compras-2026-12-11.csv");
  });
  it("formatLocalDateTime usa UTC-5", () => expect(formatLocalDateTime(NOW)).toBe("2026-12-11 17:30:00"));
});

describe("generadores de filas", () => {
  const base: SalesExportRow = {
    numberLabel: "001-001-000000007", createdAt: Date.UTC(2026, 11, 11, 22, 30), customerName: "Consumidor final", method: "efectivo",
    subtotalCents: 1000, discountCents: 100, taxCents: 135, totalCents: 1035, status: "completada", voidReason: null,
  };
  it("ventas: columnas, dólares con 2 decimales y sin cédula", () => {
    const [row] = salesCsvRows([base]);
    expect(row).toHaveLength(SALES_HEADER.length);
    expect(row.slice(0, 4)).toEqual(["001-001-000000007", "2026-12-11 17:30:00", "Consumidor final", "Efectivo"]);
    expect(row.slice(4, 8).map((c) => (c as { numeric: string }).numeric)).toEqual(["10.00", "1.00", "1.35", "10.35"]);
    expect(row.slice(8)).toEqual(["Completada", ""]);
  });
  it("ventas anuladas llevan estado y motivo", () => {
    const [row] = salesCsvRows([{ ...base, status: "anulada", voidReason: 'Error "de caja", repetido', method: null }]);
    expect(row[3]).toBe("");
    expect(row.slice(8)).toEqual(["Anulada", 'Error "de caja", repetido']);
  });
  it("inventario y lista de compras", () => {
    const sup: SupplyRow = { id: "1", name: "Café", unit: "g", stockQty: 396, minQty: 500, costPerUnitMilliCents: 1, status: "bajo" };
    expect(inventoryCsvRows([sup, { ...sup, name: "Palitos", unit: "u", stockQty: 0, minQty: 50, status: "agotado" }])).toEqual([
      ["Café", "g", 396, 500, "Bajo mínimo"],
      ["Palitos", "u", 0, 50, "Agotado"],
    ]);
    const sug: ReorderSuggestion = { supplyId: "1", name: "Fresas", unit: "g", stockQty: 720, minQty: 1200, consumedQty: 1, dailyQty: 1, coverageDays: 2.5, targetDays: 7, suggestedQty: 2500, reason: "ambos" };
    expect(shoppingCsvRows([sug])).toEqual([["Fresas", "g", 720, 1200, 2.5, 2500]]);
    expect(exportShoppingCsv([sug])).toBe(`${CSV_BOM}Insumo,Unidad,Stock,Mínimo,Cobertura (días),Cantidad sugerida\r\nFresas,g,720,1200,2.5,2500\r\n`);
    expect(exportInventoryCsv([sup]).split("\r\n")[1]).toBe("Café,g,396,500,Bajo mínimo");
  });
});

describe("exportSalesCsv contra la BD", () => {
  let db: Db;
  let cleanup: () => void;
  const D = (day: string, h: number) => dayRangeGuayaquil(day).from + h * 3_600_000; // h = hora local de Guayaquil
  const sell = (at: number, lines: { productId: string; qty: number }[], payment: Parameters<typeof createSale>[1]["payment"], customerId?: string) =>
    createSale({ db, now: () => at }, { cashierId: IDS.cashier, customerId, lines, payment });

  beforeAll(async () => {
    const t = await createTestDb();
    db = t.db;
    cleanup = t.cleanup;
    await resetFixtures(db, { helado: 100_000, cono: 1000 });
    await db.insert(customers).values({ id: "cu-evil", docType: "cedula", docNumber: "1000000002", name: '=HYPERLINK("http://x","clic"), S.A.' });
    const ok = async (p: ReturnType<typeof sell>) => {
      const r = await p;
      if (!r.ok) throw new Error("debía aprobarse");
      return r;
    };
    await ok(sell(D("2026-12-09", 12), [{ productId: IDS.cono, qty: 2 }], { method: "efectivo", receivedCents: 5000 })); // fuera (antes)
    await ok(sell(D("2026-12-10", 9), [{ productId: IDS.cono, qty: 1 }], { method: "efectivo", receivedCents: 1000 }));
    await ok(sell(D("2026-12-10", 18), [{ productId: IDS.copa, qty: 3 }, { productId: IDS.agua, qty: 1 }], { method: "tarjeta", last4: "4242" }, "cu-evil"));
    const toVoid = await ok(sell(D("2026-12-11", 11), [{ productId: IDS.copa, qty: 1 }], { method: "transferencia", reference: "TRF-1", confirmed: true }, IDS.cliente));
    await ok(sell(D("2026-12-11", 15), [{ productId: IDS.cono, qty: 3 }], { method: "efectivo", receivedCents: 5000 }));
    await ok(sell(D("2026-12-12", 10), [{ productId: IDS.agua, qty: 1 }], { method: "efectivo", receivedCents: 1000 })); // fuera (después)
    await voidInvoice({ db, now: () => D("2026-12-11", 12) }, { invoiceId: toVoid.invoice.id, reason: "Cobro duplicado, error de caja", userId: IDS.admin });
  });
  afterAll(() => cleanup());

  const q = (query: string) => db.all<Record<string, number | string>>(sql.raw(query));
  const range = { from: dayRangeGuayaquil("2026-12-10").from, to: dayRangeGuayaquil("2026-12-11").to };

  it("la suma del CSV coincide con SQL independiente (completadas, subtotal, descuento, IVA y total)", async () => {
    const { csv, rows } = await exportSalesCsv({ db }, range);
    const parsed = parseCsv(csv);
    expect(parsed[0]).toEqual([...SALES_HEADER]);
    expect(parsed).toHaveLength(rows + 1);
    const body = parsed.slice(1);
    const completed = body.filter((r) => r[8] === "Completada");
    const [o] = await q(
      `SELECT count(*) AS c, sum(total_cents) AS t, sum(subtotal_cents) AS s, sum(discount_cents) AS d, sum(tax_cents) AS x
       FROM sales WHERE status = 'completada' AND created_at >= ${range.from} AND created_at < ${range.to}`,
    );
    expect(completed).toHaveLength(Number(o.c));
    expect(completed.reduce((a, r) => a + toCents(r[7]), 0)).toBe(Number(o.t));
    expect(completed.reduce((a, r) => a + toCents(r[4]), 0)).toBe(Number(o.s));
    expect(completed.reduce((a, r) => a + toCents(r[5]), 0)).toBe(Number(o.d));
    expect(completed.reduce((a, r) => a + toCents(r[6]), 0)).toBe(Number(o.x));
    // 4 en el periodo (una anulada): solo las del 10 y 11, no las de los días vecinos.
    expect(body).toHaveLength(4);
    expect(body.filter((r) => r[8] === "Anulada")).toHaveLength(1);
  });

  it("anulada con motivo, forma de pago, sin cédula y fecha-hora de Guayaquil", async () => {
    const { csv } = await exportSalesCsv({ db }, range);
    const body = parseCsv(csv).slice(1);
    const voided = body.find((r) => r[8] === "Anulada")!;
    expect(voided[9]).toBe("Cobro duplicado, error de caja");
    expect(voided[1]).toBe("2026-12-11 11:00:00");
    expect(voided[2]).toBe("Cliente de prueba");
    expect(voided[3]).toBe("Transferencia");
    expect(csv).not.toContain("1000000001"); // ni cédulas ni RUC
    expect(csv).not.toContain("9999999999999");
    expect(body.map((r) => r[1])).toEqual([...body.map((r) => r[1])].sort()); // cronológico
    expect(body[0][2]).toBe("Consumidor final");
  });

  it("neutraliza fórmulas en el nombre del cliente y respeta las comas", async () => {
    const { csv } = await exportSalesCsv({ db }, range);
    const row = parseCsv(csv).slice(1).find((r) => r[3] === "Tarjeta")!;
    expect(row[2]).toBe(`'=HYPERLINK("http://x","clic"), S.A.`);
    expect(row).toHaveLength(SALES_HEADER.length);
  });

  it("periodo vacío: solo cabecera", async () => {
    const { csv, rows } = await exportSalesCsv({ db }, { from: 0, to: 1000 });
    expect(rows).toBe(0);
    expect(csv).toBe(`${CSV_BOM}${SALES_HEADER.join(",")}\r\n`);
  });
});
