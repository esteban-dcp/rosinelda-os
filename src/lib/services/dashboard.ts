/** Cifras del panel de gestión. Solo lectura, agregadas en SQL, en centavos. Excluye ventas anuladas. */
import { and, asc, desc, eq, gte, lt, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { categories, invoices, paymentAttempts, products, saleItems, sales, supplies } from "@/lib/db/schema";

type Deps = { db: Db; now?: () => number };

export type PaymentMethod = "efectivo" | "tarjeta" | "transferencia";
export const PAYMENT_METHODS: readonly PaymentMethod[] = ["efectivo", "tarjeta", "transferencia"];

/** Guayaquil es UTC-5 todo el año (sin horario de verano). */
export const GUAYAQUIL_OFFSET_MS = 5 * 3_600_000;
const DAY_MS = 86_400_000;

export type DateRange = { from: number; to: number }; // epoch ms, [from, to)

/** Día calendario de Guayaquil (YYYY-MM-DD) al que pertenece un instante. */
export function guayaquilDay(ms: number): string {
  return new Date(ms - GUAYAQUIL_OFFSET_MS).toISOString().slice(0, 10);
}

/** [inicio, fin) del día de Guayaquil, dado 'YYYY-MM-DD' o un instante (epoch ms). */
export function dayRangeGuayaquil(date: string | number): DateRange {
  const day = typeof date === "number" ? guayaquilDay(date) : date;
  const from = Date.parse(`${day}T00:00:00.000Z`) + GUAYAQUIL_OFFSET_MS;
  if (Number.isNaN(from)) throw new RangeError(`Fecha inválida: ${String(date)}`);
  return { from, to: from + DAY_MS };
}

export const PRESETS = ["hoy", "ayer", "7dias", "mes"] as const;
export type Preset = (typeof PRESETS)[number];
export const PRESET_LABEL: Record<Preset, string> = {
  hoy: "Hoy",
  ayer: "Ayer",
  "7dias": "Últimos 7 días",
  mes: "Este mes",
};

export function parsePreset(v: string | string[] | undefined): Preset {
  const s = Array.isArray(v) ? v[0] : v;
  return (PRESETS as readonly string[]).includes(s ?? "") ? (s as Preset) : "hoy";
}

/** Rango del preset respecto a `nowMs`. "7 días" incluye hoy; "Este mes" va del día 1 a hoy. */
export function presetRange(preset: Preset, nowMs: number): DateRange {
  const today = dayRangeGuayaquil(nowMs);
  switch (preset) {
    case "hoy":
      return today;
    case "ayer":
      return { from: today.from - DAY_MS, to: today.from };
    case "7dias":
      return { from: today.from - 6 * DAY_MS, to: today.to };
    case "mes": {
      const first = `${guayaquilDay(nowMs).slice(0, 8)}01`;
      return { from: dayRangeGuayaquil(first).from, to: today.to };
    }
  }
}

export type FlavorStat = { productId: string; name: string; qty: number; revenueCents: number };
export type IceCreamOfTheDay = { productId: string; name: string; qty: number };

export type DashboardData = {
  range: DateRange;
  sales: {
    count: number;
    subtotalCents: number;
    discountCents: number;
    taxCents: number;
    totalCents: number;
    avgTicketCents: number; // total / ventas, redondeado al centavo
  };
  voided: { count: number; totalCents: number };
  topProducts: { productId: string; name: string; qty: number; revenueCents: number }[];
  /** Ventas por sabor (categoría `sabor`) en el rango, de mayor a menor. */
  byFlavor: FlavorStat[];
  /** Sabor más vendido de los últimos 7 días (hasta `deps.now()`), o null si no hubo ventas. */
  iceCreamOfTheDay: IceCreamOfTheDay | null;
  byPayment: { method: PaymentMethod; count: number; totalCents: number }[];
  /** true si suma por forma de pago == total de ventas y hay un pago aprobado por venta. */
  consistent: boolean;
  byHour: { hour: number; count: number; totalCents: number }[]; // 24 buckets, hora de Guayaquil
  lowStock: {
    id: string;
    name: string;
    unit: "g" | "ml" | "u";
    stockQty: number;
    minQty: number;
    outOfStock: boolean;
  }[];
  recentSales: {
    saleId: string;
    invoiceId: string;
    numberLabel: string;
    createdAt: number;
    totalCents: number;
    method: PaymentMethod | null;
  }[];
};

export const TOP_PRODUCTS_LIMIT = 8;
export const LOW_STOCK_LIMIT = 10;
export const RECENT_SALES_LIMIT = 8;

const num = (v: unknown) => Number(v ?? 0);

/**
 * Ventas por sabor: suma qty e ingresos de `sale_items` cuyo producto es de una categoría
 * `kind = 'sabor'`, sin ventas anuladas, con `sales.created_at` en [from, to). Orden determinista:
 * qty desc, ingresos desc, nombre (actual del producto) asc, id asc. `onlyActive` omite productos inactivos.
 */
async function queryFlavorStats(db: Db, range: DateRange, onlyActive: boolean): Promise<FlavorStat[]> {
  const qty = sql<number>`sum(${saleItems.qty})`;
  const revenue = sql<number>`sum(${saleItems.lineTotalCents})`;
  const rows = await db
    .select({ productId: products.id, name: products.name, qty, revenue })
    .from(saleItems)
    .innerJoin(sales, eq(sales.id, saleItems.saleId))
    .innerJoin(products, eq(products.id, saleItems.productId))
    .innerJoin(categories, eq(categories.id, products.categoryId))
    .where(
      and(
        eq(categories.kind, "sabor"),
        eq(sales.status, "completada"),
        gte(sales.createdAt, range.from),
        lt(sales.createdAt, range.to),
        onlyActive ? eq(products.active, true) : undefined,
      ),
    )
    .groupBy(products.id)
    .orderBy(desc(qty), desc(revenue), asc(products.name), asc(products.id));
  return rows.map((r) => ({ productId: r.productId, name: r.name, qty: num(r.qty), revenueCents: num(r.revenue) }));
}

export async function getFlavorStats(deps: Deps, range: DateRange): Promise<FlavorStat[]> {
  return queryFlavorStats(deps.db, range, false);
}

/**
 * "Helado del día": el sabor ACTIVO más vendido en los últimos 7 días de Guayaquil (hoy incluido,
 * igual que el preset "7dias"). Desempate: más ingresos, luego nombre y id. null si no hubo ventas.
 */
export async function getIceCreamOfTheDay(deps: Deps, nowMs: number): Promise<IceCreamOfTheDay | null> {
  const [top] = await queryFlavorStats(deps.db, presetRange("7dias", nowMs), true);
  return top ? { productId: top.productId, name: top.name, qty: top.qty } : null;
}

export async function getDashboard(deps: Deps, range: DateRange): Promise<DashboardData> {
  const { db } = deps;
  const inRange = and(gte(sales.createdAt, range.from), lt(sales.createdAt, range.to));
  const done = and(inRange, eq(sales.status, "completada"));

  const totalsQ = db
    .select({
      status: sales.status,
      count: sql<number>`count(*)`,
      subtotal: sql<number>`coalesce(sum(${sales.subtotalCents}), 0)`,
      discount: sql<number>`coalesce(sum(${sales.discountCents}), 0)`,
      tax: sql<number>`coalesce(sum(${sales.taxCents}), 0)`,
      total: sql<number>`coalesce(sum(${sales.totalCents}), 0)`,
    })
    .from(sales)
    .where(inRange)
    .groupBy(sales.status);

  const qty = sql<number>`sum(${saleItems.qty})`;
  const revenue = sql<number>`sum(${saleItems.lineTotalCents})`;
  const topQ = db
    .select({
      productId: saleItems.productId,
      name: sql<string>`max(${saleItems.name})`,
      qty,
      revenue,
    })
    .from(saleItems)
    .innerJoin(sales, eq(sales.id, saleItems.saleId))
    .where(done)
    .groupBy(saleItems.productId)
    .orderBy(desc(qty), desc(revenue), saleItems.productId)
    .limit(TOP_PRODUCTS_LIMIT);

  const payQ = db
    .select({
      method: paymentAttempts.method,
      count: sql<number>`count(*)`,
      total: sql<number>`coalesce(sum(${paymentAttempts.amountCents}), 0)`,
    })
    .from(paymentAttempts)
    .innerJoin(sales, eq(sales.id, paymentAttempts.saleId))
    .where(and(done, eq(paymentAttempts.status, "aprobado")))
    .groupBy(paymentAttempts.method);

  // Hora local = ((epoch_ms - 5 h) / 3 600 000) % 24 (división entera en SQLite).
  const hour = sql<number>`(((${sales.createdAt} - ${GUAYAQUIL_OFFSET_MS}) / 3600000) % 24)`;
  const hourQ = db
    .select({
      hour,
      count: sql<number>`count(*)`,
      total: sql<number>`coalesce(sum(${sales.totalCents}), 0)`,
    })
    .from(sales)
    .where(done)
    .groupBy(hour);

  const outOfStock = sql`${supplies.stockQty} <= 0`;
  const stockQ = db
    .select({
      id: supplies.id,
      name: supplies.name,
      unit: supplies.unit,
      stockQty: supplies.stockQty,
      minQty: supplies.minQty,
    })
    .from(supplies)
    .where(sql`${supplies.stockQty} <= 0 OR (${supplies.minQty} > 0 AND ${supplies.stockQty} <= ${supplies.minQty})`)
    .orderBy(
      sql`CASE WHEN ${outOfStock} THEN 0 ELSE 1 END`,
      sql`CAST(${supplies.stockQty} AS REAL) / CASE WHEN ${supplies.minQty} > 0 THEN ${supplies.minQty} ELSE 1 END`,
      supplies.name,
    )
    .limit(LOW_STOCK_LIMIT);

  const recentQ = db
    .select({
      saleId: sales.id,
      invoiceId: invoices.id,
      numberLabel: invoices.numberLabel,
      createdAt: sales.createdAt,
      totalCents: sales.totalCents,
      method: sql<PaymentMethod | null>`(SELECT ${paymentAttempts.method} FROM ${paymentAttempts} WHERE ${paymentAttempts.saleId} = ${sales.id} AND ${paymentAttempts.status} = 'aprobado' ORDER BY ${paymentAttempts.createdAt} LIMIT 1)`,
    })
    .from(sales)
    .innerJoin(invoices, eq(invoices.saleId, sales.id))
    .where(done)
    .orderBy(desc(sales.createdAt), desc(invoices.number))
    .limit(RECENT_SALES_LIMIT);

  const [totalsRows, top, flavors, iceCream, pay, hours, low, recent] = await Promise.all([
    totalsQ,
    topQ,
    getFlavorStats(deps, range),
    getIceCreamOfTheDay(deps, (deps.now ?? Date.now)()),
    payQ,
    hourQ,
    stockQ,
    recentQ,
  ]);

  const completed = totalsRows.find((r) => r.status === "completada");
  const voidedRow = totalsRows.find((r) => r.status === "anulada");
  const count = num(completed?.count);
  const totalCents = num(completed?.total);

  const byPayment = PAYMENT_METHODS.map((method) => {
    const r = pay.find((p) => p.method === method);
    return { method, count: num(r?.count), totalCents: num(r?.total) };
  });
  const payTotal = byPayment.reduce((a, p) => a + p.totalCents, 0);
  const payCount = byPayment.reduce((a, p) => a + p.count, 0);

  const byHour = Array.from({ length: 24 }, (_, h) => {
    const r = hours.find((x) => num(x.hour) === h);
    return { hour: h, count: num(r?.count), totalCents: num(r?.total) };
  });

  return {
    range,
    sales: {
      count,
      subtotalCents: num(completed?.subtotal),
      discountCents: num(completed?.discount),
      taxCents: num(completed?.tax),
      totalCents,
      avgTicketCents: count > 0 ? Math.round(totalCents / count) : 0,
    },
    voided: { count: num(voidedRow?.count), totalCents: num(voidedRow?.total) },
    topProducts: top.map((t) => ({
      productId: t.productId,
      name: t.name,
      qty: num(t.qty),
      revenueCents: num(t.revenue),
    })),
    byFlavor: flavors,
    iceCreamOfTheDay: iceCream,
    byPayment,
    consistent: payTotal === totalCents && payCount === count,
    byHour,
    lowStock: low.map((s) => ({ ...s, outOfStock: s.stockQty <= 0 })),
    recentSales: recent.map((r) => ({ ...r, totalCents: num(r.totalCents) })),
  };
}

// ───────────── Mapa de calor día × hora y comparativo semanal ─────────────

/** Horas del mapa de calor (hora de Guayaquil, apertura habitual de la heladería). */
export const HEATMAP_HOURS: readonly number[] = Array.from({ length: 11 }, (_, i) => 9 + i); // 9..19
export const HEATMAP_DAYS = 14;
/** 0 = lunes … 6 = domingo. */
export const WEEKDAY_LABEL = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"] as const;

export type HeatCell = { weekday: number; hour: number; count: number; totalCents: number };
export type SalesHeatmap = {
  range: DateRange;
  hours: readonly number[];
  /** 7 filas (lunes a domingo) × HEATMAP_HOURS columnas. */
  rows: { weekday: number; label: string; cells: HeatCell[] }[];
  /** Mayor número de ventas en una celda (0 si no hubo ventas en el horario). */
  maxCount: number;
  /** Ventas completadas del rango fuera de 9:00–19:59 (no se dibujan, se mencionan). */
  outsideCount: number;
  totalCount: number;
};

/**
 * Ventas completadas de los últimos `HEATMAP_DAYS` días de Guayaquil (hoy incluido) agrupadas por
 * día de la semana y hora local. Días desde la época en hora local: (ms - 5 h) / 86 400 000; el
 * 1-1-1970 fue jueves, así que lunes = 0 es (días + 3) % 7.
 */
export async function getSalesHeatmap(deps: Deps, nowMs: number): Promise<SalesHeatmap> {
  const today = dayRangeGuayaquil(nowMs);
  const range = { from: today.from - (HEATMAP_DAYS - 1) * DAY_MS, to: today.to };
  const local = sql`(${sales.createdAt} - ${sql.raw(String(GUAYAQUIL_OFFSET_MS))})`;
  const weekday = sql<number>`((${local} / ${sql.raw(String(DAY_MS))}) + 3) % 7`;
  const hour = sql<number>`(${local} / 3600000) % 24`;
  const rows = await deps.db
    .select({ weekday, hour, count: sql<number>`count(*)`, total: sql<number>`coalesce(sum(${sales.totalCents}), 0)` })
    .from(sales)
    .where(and(eq(sales.status, "completada"), gte(sales.createdAt, range.from), lt(sales.createdAt, range.to)))
    .groupBy(weekday, hour);

  const key = (w: number, h: number) => `${w}:${h}`;
  const found = new Map(rows.map((r) => [key(num(r.weekday), num(r.hour)), r]));
  let maxCount = 0;
  let inside = 0;
  const out = WEEKDAY_LABEL.map((label, w) => ({
    weekday: w,
    label,
    cells: HEATMAP_HOURS.map((h) => {
      const r = found.get(key(w, h));
      const cell = { weekday: w, hour: h, count: num(r?.count), totalCents: num(r?.total) };
      maxCount = Math.max(maxCount, cell.count);
      inside += cell.count;
      return cell;
    }),
  }));
  const totalCount = rows.reduce((a, r) => a + num(r.count), 0);
  return { range, hours: HEATMAP_HOURS, rows: out, maxCount, outsideCount: totalCount - inside, totalCount };
}

export type PeriodFigures = { count: number; totalCents: number; avgTicketCents: number };
export type WeekdayComparison = {
  /** Hoy desde las 00:00 hasta `nowMs`. */
  today: PeriodFigures & DateRange;
  /** El mismo día de la semana pasada, de 00:00 a la misma hora (comparación justa a mitad del día). */
  lastWeek: PeriodFigures & DateRange;
};

async function figures(db: Db, range: DateRange): Promise<PeriodFigures> {
  const [r] = await db
    .select({ count: sql<number>`count(*)`, total: sql<number>`coalesce(sum(${sales.totalCents}), 0)` })
    .from(sales)
    .where(and(eq(sales.status, "completada"), gte(sales.createdAt, range.from), lt(sales.createdAt, range.to)));
  const count = num(r?.count);
  const totalCents = num(r?.total);
  return { count, totalCents, avgTicketCents: count > 0 ? Math.round(totalCents / count) : 0 };
}

/** "Hoy vs. mismo día de la semana pasada", ambos cortados a la misma hora local. Sin anuladas. */
export async function getWeekdayComparison(deps: Deps, nowMs: number): Promise<WeekdayComparison> {
  const start = dayRangeGuayaquil(nowMs).from;
  const todayRange = { from: start, to: nowMs + 1 };
  const lastRange = { from: start - 7 * DAY_MS, to: nowMs + 1 - 7 * DAY_MS };
  const [today, lastWeek] = await Promise.all([figures(deps.db, todayRange), figures(deps.db, lastRange)]);
  return { today: { ...today, ...todayRange }, lastWeek: { ...lastWeek, ...lastRange } };
}

export type Variation = { dir: "up" | "down" | "same"; pct: number | null };

/**
 * Variación de `current` respecto a `previous` en % (1 decimal, half-up sobre el valor absoluto).
 * Sin base (previous = 0): `pct` null; sube si hay algo hoy, igual si ambos son 0.
 */
export function variation(current: number, previous: number): Variation {
  if (previous === 0) return { dir: current > 0 ? "up" : "same", pct: null };
  const diff = current - previous;
  const pct = Math.round((Math.abs(diff) * 1000) / previous) / 10;
  return { dir: diff > 0 ? "up" : diff < 0 ? "down" : "same", pct: diff < 0 ? -pct : pct };
}

/** Instante actual (envoltorio para páginas: evita llamar a Date.now() directamente en el render). */
export const currentTimeMs = () => Date.now();
