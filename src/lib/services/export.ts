/**
 * Exportación a CSV (solo admin): ventas del periodo, inventario y lista de compras (reposición).
 * Las consultas son de solo lectura; los generadores de filas son puros (probados sin BD) y
 * todo el dinero sale de centavos enteros a dólares con 2 decimales (ver domain/csv.ts).
 */
import { and, asc, eq, gte, lt, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { customers, invoices, paymentAttempts, sales } from "@/lib/db/schema";
import { toCsv, usd, type CsvCell } from "@/lib/domain/csv";
import { dayRangeGuayaquil, GUAYAQUIL_OFFSET_MS, guayaquilDay, parsePreset, presetRange, type DateRange, type PaymentMethod } from "./dashboard";
import type { ReorderSuggestion, SupplyRow } from "./inventory";

type Deps = { db: Db };

export const MAX_EXPORT_DAYS = 366;
const DAY_MS = 86_400_000;

// ───────────── periodo ─────────────

const isDay = (s: string | undefined): s is string =>
  typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

export type ExportRange = { range: DateRange; fromDay: string; toDay: string };

/**
 * Periodo a exportar: `desde` y `hasta` (YYYY-MM-DD de Guayaquil, ambos inclusivos) o, sin ellos,
 * el preset del Resumen (`periodo`: hoy, ayer, 7dias, mes; por defecto "hoy", igual que el Resumen).
 */
export function resolveExportRange(
  p: { desde?: string; hasta?: string; periodo?: string },
  nowMs: number,
): { ok: true; value: ExportRange } | { ok: false; error: string } {
  if (p.desde !== undefined || p.hasta !== undefined) {
    if (!isDay(p.desde) || !isDay(p.hasta)) return { ok: false, error: "Indica `desde` y `hasta` con formato AAAA-MM-DD." };
    if (p.desde > p.hasta) return { ok: false, error: "`desde` no puede ser posterior a `hasta`." };
    const range = { from: dayRangeGuayaquil(p.desde).from, to: dayRangeGuayaquil(p.hasta).to };
    if ((range.to - range.from) / DAY_MS > MAX_EXPORT_DAYS) return { ok: false, error: `El periodo no puede superar ${MAX_EXPORT_DAYS} días.` };
    return { ok: true, value: { range, fromDay: p.desde, toDay: p.hasta } };
  }
  const range = presetRange(parsePreset(p.periodo), nowMs);
  return { ok: true, value: { range, fromDay: guayaquilDay(range.from), toDay: guayaquilDay(range.to - 1) } };
}

/** `rosinelda-<tipo>-AAAA-MM-DD.csv` con el día (de Guayaquil) de la exportación. */
export const exportFileName = (kind: "ventas" | "inventario" | "compras", nowMs: number) => `rosinelda-${kind}-${guayaquilDay(nowMs)}.csv`;

// ───────────── ventas ─────────────

export type SalesExportRow = {
  numberLabel: string;
  createdAt: number;
  customerName: string;
  method: PaymentMethod | null;
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  totalCents: number;
  status: "completada" | "anulada";
  voidReason: string | null;
};

export const SALES_HEADER = ["Factura", "Fecha y hora (Guayaquil)", "Cliente", "Forma de pago", "Subtotal", "Descuentos", "IVA", "Total", "Estado", "Motivo de anulación"] as const;
const METHOD_LABEL: Record<PaymentMethod, string> = { efectivo: "Efectivo", tarjeta: "Tarjeta", transferencia: "Transferencia" };
const STATUS_LABEL = { completada: "Completada", anulada: "Anulada" } as const;

/** 'AAAA-MM-DD HH:MM:SS' en hora de Guayaquil (UTC-5 fijo). */
export const formatLocalDateTime = (ms: number) => new Date(ms - GUAYAQUIL_OFFSET_MS).toISOString().slice(0, 19).replace("T", " ");

/** Cliente sin cédula/RUC: solo el nombre (el "Consumidor final" ya se llama así). */
export function salesCsvRows(rows: readonly SalesExportRow[]): CsvCell[][] {
  return rows.map((r) => [
    r.numberLabel,
    formatLocalDateTime(r.createdAt),
    r.customerName || "Consumidor final",
    r.method ? METHOD_LABEL[r.method] : "",
    usd(r.subtotalCents),
    usd(r.discountCents),
    usd(r.taxCents),
    usd(r.totalCents),
    STATUS_LABEL[r.status],
    r.voidReason ?? "",
  ]);
}

export async function getSalesExportRows(deps: Deps, range: DateRange): Promise<SalesExportRow[]> {
  const rows = await deps.db
    .select({
      numberLabel: invoices.numberLabel,
      createdAt: sales.createdAt,
      customerName: customers.name,
      method: sql<PaymentMethod | null>`(SELECT ${paymentAttempts.method} FROM ${paymentAttempts} WHERE ${paymentAttempts.saleId} = ${sales.id} AND ${paymentAttempts.status} = 'aprobado' ORDER BY ${paymentAttempts.createdAt} LIMIT 1)`,
      subtotalCents: sales.subtotalCents,
      discountCents: sales.discountCents,
      taxCents: sales.taxCents,
      totalCents: sales.totalCents,
      status: sales.status,
      voidReason: invoices.voidReason,
    })
    .from(sales)
    .innerJoin(invoices, eq(invoices.saleId, sales.id))
    .innerJoin(customers, eq(customers.id, sales.customerId))
    .where(and(gte(sales.createdAt, range.from), lt(sales.createdAt, range.to)))
    .orderBy(asc(sales.createdAt), asc(invoices.number));
  return rows;
}

export async function exportSalesCsv(deps: Deps, range: DateRange): Promise<{ csv: string; rows: number }> {
  const rows = await getSalesExportRows(deps, range);
  return { csv: toCsv(SALES_HEADER, salesCsvRows(rows)), rows: rows.length };
}

// ───────────── inventario ─────────────

export const INVENTORY_HEADER = ["Insumo", "Unidad", "Stock", "Mínimo", "Estado"] as const;
const SUPPLY_STATUS_LABEL = { ok: "En stock", bajo: "Bajo mínimo", agotado: "Agotado" } as const;

export const inventoryCsvRows = (supplies: readonly SupplyRow[]): CsvCell[][] =>
  supplies.map((s) => [s.name, s.unit, s.stockQty, s.minQty, SUPPLY_STATUS_LABEL[s.status]]);

export const exportInventoryCsv = (supplies: readonly SupplyRow[]) => toCsv(INVENTORY_HEADER, inventoryCsvRows(supplies));

// ───────────── lista de compras (reposición) ─────────────

export const SHOPPING_HEADER = ["Insumo", "Unidad", "Stock", "Mínimo", "Cobertura (días)", "Cantidad sugerida"] as const;

export const shoppingCsvRows = (suggestions: readonly ReorderSuggestion[]): CsvCell[][] =>
  suggestions.map((s) => [s.name, s.unit, s.stockQty, s.minQty, s.coverageDays, s.suggestedQty]);

export const exportShoppingCsv = (suggestions: readonly ReorderSuggestion[]) => toCsv(SHOPPING_HEADER, shoppingCsvRows(suggestions));

/** Respuesta de descarga: CSV UTF-8 (con BOM), adjunto y sin caché (datos del negocio). */
export function csvResponse(csv: string, fileName: string): Response {
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
