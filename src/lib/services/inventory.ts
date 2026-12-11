/**
 * Servicio de inventario: insumos, ingresos, ajustes, historial y recetas.
 *
 * Reglas del concurso que se garantizan aquí:
 * - Cantidades SIEMPRE enteras en la unidad base (g, ml, u): se validan con zod, sin floats.
 * - Todo lo que escribe va en UNA transacción: UPDATE de stock + INSERT del movimiento.
 * - El stock nunca queda negativo: el UPDATE es condicional (stock + delta >= 0) y la BD
 *   tiene además un CHECK. Así stock_qty == suma de stock_movements.qty siempre.
 * - Las recetas se reemplazan en bloque; solo afectan a ventas futuras (las pasadas ya
 *   tienen sus movimientos 'venta' guardados).
 */
import { and, asc, count, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db/client";
import {
  categories,
  invoices,
  products,
  recipeItems,
  settings,
  stockMovements,
  supplies,
  users,
} from "@/lib/db/schema";
import { DomainError } from "@/lib/domain/errors";
import type { Deps } from "./sales";
import { parseReorderCoverDays } from "./settings";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export const UNITS = ["g", "ml", "u"] as const;
export type Unit = (typeof UNITS)[number];
export const MOVEMENT_TYPES = ["ingreso", "venta", "anulacion", "ajuste"] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];
export type SupplyStatus = "ok" | "bajo" | "agotado";

export const MIN_REASON_LENGTH = 5;
export const MAX_REASON_LENGTH = 300;
export const MAX_QTY = 1_000_000_000; // tope de cordura (1 000 000 kg)
export const MAX_RECIPE_ITEMS = 40;
export const MOVEMENTS_PAGE_SIZE = 20;

// ───────────── validación ─────────────

const qty = (label: string) =>
  z
    .number({ error: `${label} debe ser un número.` })
    .int(`${label} debe ser un número entero.`)
    .safe(`${label} es demasiado grande.`);
const positiveQty = (label: string) =>
  qty(label).min(1, `${label} debe ser mayor que 0.`).max(MAX_QTY, `${label} es demasiado grande.`);
const nonNegQty = (label: string) =>
  qty(label).min(0, `${label} no puede ser negativa.`).max(MAX_QTY, `${label} es demasiado grande.`);
const idStr = (label: string) => z.string({ error: `${label} es obligatorio.` }).min(1, `${label} es obligatorio.`).max(100);
const reason = z
  .string({ error: "El motivo es obligatorio." })
  .trim()
  .min(MIN_REASON_LENGTH, `El motivo debe tener al menos ${MIN_REASON_LENGTH} caracteres.`)
  .max(MAX_REASON_LENGTH, `El motivo es demasiado largo (máx. ${MAX_REASON_LENGTH}).`);
const supplyName = z
  .string({ error: "El nombre es obligatorio." })
  .trim()
  .min(2, "El nombre debe tener al menos 2 caracteres.")
  .max(80, "El nombre es demasiado largo (máx. 80).");
const unit = z.enum(UNITS, { error: "La unidad debe ser g, ml o u." });

export const createSupplySchema = z.object({
  name: supplyName,
  unit,
  minQty: nonNegQty("El mínimo").default(0),
  costPerUnitMilliCents: nonNegQty("El costo").default(0),
  initialStock: nonNegQty("El stock inicial").default(0),
  userId: idStr("El usuario").optional(),
});
export const updateSupplySchema = z.object({
  supplyId: idStr("El insumo"),
  name: supplyName,
  unit,
  minQty: nonNegQty("El mínimo"),
  costPerUnitMilliCents: nonNegQty("El costo"),
});
export const receiveStockSchema = z.object({
  supplyId: idStr("El insumo"),
  qty: positiveQty("La cantidad"),
  note: z.string().trim().max(MAX_REASON_LENGTH, "La nota es demasiado larga.").default(""),
  userId: idStr("El usuario"),
});
export const adjustStockSchema = z.object({
  supplyId: idStr("El insumo"),
  // 'delta': suma/resta con signo. 'absolute': conteo físico (stock resultante).
  mode: z.enum(["delta", "absolute"], { error: "Modo de ajuste inválido." }),
  value: qty("El valor").min(-MAX_QTY, "El valor es demasiado grande.").max(MAX_QTY, "El valor es demasiado grande."),
  reason,
  userId: idStr("El usuario"),
});
export const recipeSchema = z.object({
  productId: idStr("El producto"),
  items: z
    .array(z.object({ supplyId: idStr("El insumo"), qty: positiveQty("La cantidad") }), { error: "Receta inválida." })
    .max(MAX_RECIPE_ITEMS, `Una receta admite como máximo ${MAX_RECIPE_ITEMS} insumos.`),
});

function parse<T extends z.ZodType>(schema: T, raw: unknown): z.output<T> {
  const r = schema.safeParse(raw);
  if (!r.success) throw new DomainError("DATOS_INVALIDOS", r.error.issues[0]?.message ?? "Datos inválidos.");
  return r.data;
}

// ───────────── helpers ─────────────

function isBusy(e: unknown): boolean {
  const err = e as { code?: string; message?: string; cause?: unknown } | null;
  if (!err) return false;
  return /SQLITE_BUSY|database is locked/i.test(`${err.code ?? ""} ${err.message ?? ""}`) || isBusy(err.cause);
}

/** Reintenta SOLO si la transacción no llegó a empezar (BUSY/locked): todo se revirtió. */
async function writeTx<T>(db: Db, fn: (tx: Tx) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.transaction(fn);
    } catch (e) {
      if (attempt >= 40 || !isBusy(e)) throw e;
      await new Promise((r) => setTimeout(r, 10 + Math.floor(Math.random() * 40)));
    }
  }
}

export function supplyStatus(stockQty: number, minQty: number): SupplyStatus {
  if (stockQty <= 0) return "agotado";
  if (minQty > 0 && stockQty <= minQty) return "bajo";
  return "ok";
}

async function assertUser(tx: Tx, userId: string) {
  const [u] = await tx.select({ id: users.id, active: users.active }).from(users).where(eq(users.id, userId));
  if (!u || !u.active) throw new DomainError("USUARIO_INVALIDO", "Usuario inexistente o inactivo.");
}

async function assertNameFree(tx: Tx, name: string, exceptId?: string) {
  const rows = await tx
    .select({ id: supplies.id })
    .from(supplies)
    .where(sql`lower(${supplies.name}) = lower(${name})`);
  if (rows.some((r) => r.id !== exceptId)) {
    throw new DomainError("NOMBRE_DUPLICADO", `Ya existe un insumo llamado "${name}".`);
  }
}

/** UPDATE condicional + INSERT del movimiento; nunca deja stock negativo. Devuelve el stock resultante. */
async function applyMovement(
  tx: Tx,
  m: { supplyId: string; type: MovementType; delta: number; userId: string; note: string; nowMs: number },
): Promise<{ name: string; unit: Unit; stockQty: number }> {
  const [row] = await tx
    .update(supplies)
    .set({ stockQty: sql`${supplies.stockQty} + ${m.delta}` })
    .where(and(eq(supplies.id, m.supplyId), sql`${supplies.stockQty} + ${m.delta} >= 0`))
    .returning({ name: supplies.name, unit: supplies.unit, stockQty: supplies.stockQty });
  if (!row) {
    const [s] = await tx.select().from(supplies).where(eq(supplies.id, m.supplyId));
    if (!s) throw new DomainError("INSUMO_NO_ENCONTRADO", "El insumo no existe.");
    throw new DomainError(
      "STOCK_NEGATIVO",
      `No se puede dejar el stock en negativo: hay ${s.stockQty} ${s.unit} y el ajuste resta ${-m.delta} ${s.unit}.`,
    );
  }
  await tx.insert(stockMovements).values({
    supplyId: m.supplyId,
    type: m.type,
    qty: m.delta,
    refType: null,
    refId: null,
    userId: m.userId,
    note: m.note,
    createdAt: m.nowMs,
  });
  return row;
}

// ───────────── insumos ─────────────

export type SupplyRow = {
  id: string;
  name: string;
  unit: Unit;
  stockQty: number;
  minQty: number;
  costPerUnitMilliCents: number;
  status: SupplyStatus;
};

export async function listSupplies(deps: Deps): Promise<SupplyRow[]> {
  const rows = await deps.db.select().from(supplies).orderBy(asc(sql`lower(${supplies.name})`));
  return rows.map((s) => ({
    id: s.id,
    name: s.name,
    unit: s.unit,
    stockQty: s.stockQty,
    minQty: s.minQty,
    costPerUnitMilliCents: s.costPerUnitMilliCents,
    status: supplyStatus(s.stockQty, s.minQty),
  }));
}

/** Insumos en alerta (bajo el mínimo o agotados): primero los agotados. */
export async function getLowStockSupplies(deps: Deps): Promise<SupplyRow[]> {
  const all = await listSupplies(deps);
  return all
    .filter((s) => s.status !== "ok")
    .sort((a, b) => Number(b.status === "agotado") - Number(a.status === "agotado") || a.name.localeCompare(b.name, "es"));
}

export async function createSupply(deps: Deps, raw: unknown): Promise<SupplyRow> {
  const input = parse(createSupplySchema, raw);
  const now = deps.now ?? Date.now;
  return writeTx(deps.db, async (tx) => {
    await assertNameFree(tx, input.name);
    if (input.initialStock > 0) {
      if (!input.userId) throw new DomainError("USUARIO_INVALIDO", "Falta el usuario que registra el stock inicial.");
      await assertUser(tx, input.userId);
    }
    const [s] = await tx
      .insert(supplies)
      .values({
        name: input.name,
        unit: input.unit,
        stockQty: input.initialStock,
        minQty: input.minQty,
        costPerUnitMilliCents: input.costPerUnitMilliCents,
        createdAt: now(),
      })
      .returning();
    if (input.initialStock > 0) {
      // Mantiene la invariante stock == suma de movimientos desde el primer día.
      await tx.insert(stockMovements).values({
        supplyId: s.id,
        type: "ingreso",
        qty: input.initialStock,
        userId: input.userId,
        note: "Stock inicial",
        createdAt: now(),
      });
    }
    return {
      id: s.id,
      name: s.name,
      unit: s.unit,
      stockQty: s.stockQty,
      minQty: s.minQty,
      costPerUnitMilliCents: s.costPerUnitMilliCents,
      status: supplyStatus(s.stockQty, s.minQty),
    };
  });
}

/** No toca el stock. La unidad solo cambia mientras el insumo no tenga movimientos ni recetas. */
export async function updateSupply(deps: Deps, raw: unknown): Promise<SupplyRow> {
  const input = parse(updateSupplySchema, raw);
  return writeTx(deps.db, async (tx) => {
    const [cur] = await tx.select().from(supplies).where(eq(supplies.id, input.supplyId));
    if (!cur) throw new DomainError("INSUMO_NO_ENCONTRADO", "El insumo no existe.");
    await assertNameFree(tx, input.name, cur.id);
    if (cur.unit !== input.unit) {
      const [{ n: mv }] = await tx.select({ n: count() }).from(stockMovements).where(eq(stockMovements.supplyId, cur.id));
      const [{ n: rc }] = await tx.select({ n: count() }).from(recipeItems).where(eq(recipeItems.supplyId, cur.id));
      if (mv > 0 || rc > 0) {
        throw new DomainError(
          "UNIDAD_BLOQUEADA",
          "No se puede cambiar la unidad: el insumo ya tiene movimientos o se usa en recetas.",
        );
      }
    }
    const [s] = await tx
      .update(supplies)
      .set({
        name: input.name,
        unit: input.unit,
        minQty: input.minQty,
        costPerUnitMilliCents: input.costPerUnitMilliCents,
      })
      .where(eq(supplies.id, cur.id))
      .returning();
    return {
      id: s.id,
      name: s.name,
      unit: s.unit,
      stockQty: s.stockQty,
      minQty: s.minQty,
      costPerUnitMilliCents: s.costPerUnitMilliCents,
      status: supplyStatus(s.stockQty, s.minQty),
    };
  });
}

export type StockChangeResult = { supplyId: string; name: string; unit: Unit; delta: number; stockQty: number };

/** Ingreso de mercadería: suma `qty` (>0) y registra el movimiento 'ingreso'. */
export async function receiveStock(deps: Deps, raw: unknown): Promise<StockChangeResult> {
  const input = parse(receiveStockSchema, raw);
  const now = deps.now ?? Date.now;
  return writeTx(deps.db, async (tx) => {
    await assertUser(tx, input.userId);
    const r = await applyMovement(tx, {
      supplyId: input.supplyId,
      type: "ingreso",
      delta: input.qty,
      userId: input.userId,
      note: input.note,
      nowMs: now(),
    });
    return { supplyId: input.supplyId, name: r.name, unit: r.unit, delta: input.qty, stockQty: r.stockQty };
  });
}

/**
 * Ajuste manual con motivo obligatorio. 'delta': cantidad con signo; 'absolute': conteo
 * físico (el movimiento guarda la diferencia contra el stock leído dentro de la transacción).
 */
export async function adjustStock(deps: Deps, raw: unknown): Promise<StockChangeResult> {
  const input = parse(adjustStockSchema, raw);
  const now = deps.now ?? Date.now;
  if (input.mode === "absolute" && input.value < 0) {
    throw new DomainError("DATOS_INVALIDOS", "El conteo no puede ser negativo.");
  }
  return writeTx(deps.db, async (tx) => {
    await assertUser(tx, input.userId);
    let delta = input.value;
    let note: string = input.reason;
    if (input.mode === "absolute") {
      const [s] = await tx.select().from(supplies).where(eq(supplies.id, input.supplyId));
      if (!s) throw new DomainError("INSUMO_NO_ENCONTRADO", "El insumo no existe.");
      delta = input.value - s.stockQty;
      note = `${input.reason} (conteo: ${input.value} ${s.unit}, antes ${s.stockQty} ${s.unit})`;
    }
    if (delta === 0) throw new DomainError("SIN_CAMBIOS", "El ajuste no cambia el stock.");
    const r = await applyMovement(tx, {
      supplyId: input.supplyId,
      type: "ajuste",
      delta,
      userId: input.userId,
      note,
      nowMs: now(),
    });
    return { supplyId: input.supplyId, name: r.name, unit: r.unit, delta, stockQty: r.stockQty };
  });
}

// ───────────── historial ─────────────

export type MovementFilters = {
  supplyId?: string;
  type?: MovementType;
  /** epoch ms inclusivo */
  from?: number;
  to?: number;
  limit?: number;
  offset?: number;
};

export type MovementRow = {
  id: string;
  supplyId: string;
  supplyName: string;
  unit: Unit;
  type: MovementType;
  qty: number;
  note: string;
  createdAt: number;
  userId: string | null;
  userName: string | null;
  refType: string | null;
  refId: string | null;
  /** Factura asociada (ventas y anulaciones) para enlazarla. */
  invoiceId: string | null;
  invoiceLabel: string | null;
};

export async function listMovements(
  deps: Deps,
  filters: MovementFilters = {},
): Promise<{ rows: MovementRow[]; total: number }> {
  const limit = Math.min(Math.max(Math.trunc(filters.limit ?? MOVEMENTS_PAGE_SIZE), 1), 200);
  const offset = Math.max(Math.trunc(filters.offset ?? 0), 0);
  const where = and(
    filters.supplyId ? eq(stockMovements.supplyId, filters.supplyId) : undefined,
    filters.type ? eq(stockMovements.type, filters.type) : undefined,
    filters.from !== undefined ? gte(stockMovements.createdAt, filters.from) : undefined,
    filters.to !== undefined ? lte(stockMovements.createdAt, filters.to) : undefined,
  );
  const [{ n: total }] = await deps.db.select({ n: count() }).from(stockMovements).where(where);
  const rows = await deps.db
    .select({
      id: stockMovements.id,
      supplyId: stockMovements.supplyId,
      supplyName: supplies.name,
      unit: supplies.unit,
      type: stockMovements.type,
      qty: stockMovements.qty,
      note: stockMovements.note,
      createdAt: stockMovements.createdAt,
      userId: stockMovements.userId,
      userName: users.name,
      refType: stockMovements.refType,
      refId: stockMovements.refId,
      invoiceId: invoices.id,
      invoiceLabel: invoices.numberLabel,
    })
    .from(stockMovements)
    .innerJoin(supplies, eq(supplies.id, stockMovements.supplyId))
    .leftJoin(users, eq(users.id, stockMovements.userId))
    .leftJoin(invoices, and(eq(stockMovements.refType, "sale"), eq(invoices.saleId, stockMovements.refId)))
    .where(where)
    .orderBy(desc(stockMovements.createdAt), desc(stockMovements.id))
    .limit(limit)
    .offset(offset);
  return { rows, total };
}

// ───────────── recetas ─────────────

export type RecipeLine = { supplyId: string; name: string; unit: Unit; qty: number };

export async function getRecipe(deps: Deps, productId: string): Promise<RecipeLine[]> {
  return deps.db
    .select({ supplyId: recipeItems.supplyId, name: supplies.name, unit: supplies.unit, qty: recipeItems.qty })
    .from(recipeItems)
    .innerJoin(supplies, eq(supplies.id, recipeItems.supplyId))
    .where(eq(recipeItems.productId, productId))
    .orderBy(asc(sql`lower(${supplies.name})`));
}

/** Reemplaza la receta completa en una transacción. `items: []` deja el producto sin receta. */
export async function setRecipe(deps: Deps, raw: unknown): Promise<RecipeLine[]> {
  const input = parse(recipeSchema, raw);
  const ids = input.items.map((i) => i.supplyId);
  if (new Set(ids).size !== ids.length) {
    throw new DomainError("INSUMO_DUPLICADO", "Un insumo no puede repetirse en la receta.");
  }
  await writeTx(deps.db, async (tx) => {
    const [p] = await tx.select({ id: products.id }).from(products).where(eq(products.id, input.productId));
    if (!p) throw new DomainError("PRODUCTO_NO_ENCONTRADO", "El producto no existe.");
    if (ids.length > 0) {
      const found = await tx.select({ id: supplies.id }).from(supplies).where(inArray(supplies.id, ids));
      if (found.length !== ids.length) throw new DomainError("INSUMO_NO_ENCONTRADO", "Algún insumo de la receta no existe.");
    }
    await tx.delete(recipeItems).where(eq(recipeItems.productId, input.productId));
    if (input.items.length > 0) {
      await tx.insert(recipeItems).values(input.items.map((i) => ({ productId: input.productId, supplyId: i.supplyId, qty: i.qty })));
    }
  });
  return getRecipe(deps, input.productId);
}

export type ProductRecipeStatus = {
  productId: string;
  name: string;
  categoryName: string;
  active: boolean;
  itemCount: number;
  hasRecipe: boolean;
};

export async function listProductsWithRecipeStatus(deps: Deps): Promise<ProductRecipeStatus[]> {
  const rows = await deps.db
    .select({
      productId: products.id,
      name: products.name,
      categoryName: categories.name,
      active: products.active,
      itemCount: count(recipeItems.supplyId),
    })
    .from(products)
    .innerJoin(categories, eq(categories.id, products.categoryId))
    .leftJoin(recipeItems, eq(recipeItems.productId, products.id))
    .groupBy(products.id)
    .orderBy(asc(categories.sort), asc(products.sort), asc(sql`lower(${products.name})`));
  return rows.map((r) => ({ ...r, hasRecipe: r.itemCount > 0 }));
}

// ───────────── sugerencia de reposición ─────────────

/** Ventana de consumo: los últimos 14 días, (nowMs − 14 d, nowMs]. */
export const REORDER_WINDOW_DAYS = 14;
const DAY_MS = 86_400_000;
/**
 * Múltiplo de compra por unidad: la cantidad sugerida se redondea HACIA ARRIBA a este paso
 * (medio kilo, medio litro, decena de unidades).
 */
export const REORDER_STEP: Record<Unit, number> = { g: 500, ml: 500, u: 10 };

export type ReorderSuggestion = {
  supplyId: string;
  name: string;
  unit: Unit;
  stockQty: number;
  minQty: number;
  /** Consumo neto de la ventana (ventas − reposiciones por anulación), en unidad base. */
  consumedQty: number;
  /** Consumo medio diario = consumedQty / 14 (2 decimales). */
  dailyQty: number;
  /** Días que alcanza el stock al ritmo actual = stock / consumo diario (1 decimal, truncado). */
  coverageDays: number;
  /** Días de cobertura buscados (setting `reorder_cover_days`). */
  targetDays: number;
  /** Cantidad a comprar, múltiplo de REORDER_STEP[unit]; siempre > 0. */
  suggestedQty: number;
  reason: "cobertura" | "minimo" | "ambos";
};

/**
 * Insumos a reponer, del más al menos urgente (menor cobertura primero; empate: nombre).
 * Consumo = −Σ(movimientos 'venta' y 'anulacion') en la ventana: las ventas restan y las anulaciones
 * devuelven; ingresos y ajustes se ignoran. Entra solo si consumo > 0 y (cobertura < N días o stock ≤ mínimo).
 * Objetivo = consumo de N días (redondeado arriba) + mínimo como colchón; sugerido = objetivo − stock,
 * redondeado arriba al paso de la unidad. Todo con enteros: cobertura < N ⇔ stock·14 < N·consumo.
 */
export async function getReorderSuggestions(deps: Deps, nowMs: number): Promise<ReorderSuggestion[]> {
  const { db } = deps;
  const from = nowMs - REORDER_WINDOW_DAYS * DAY_MS;
  const net = sql<number>`-sum(${stockMovements.qty})`;
  const [coverRow, consumption, all] = await Promise.all([
    db.select({ value: settings.value }).from(settings).where(eq(settings.key, "reorder_cover_days")),
    db
      .select({ supplyId: stockMovements.supplyId, net })
      .from(stockMovements)
      .where(
        and(
          inArray(stockMovements.type, ["venta", "anulacion"]),
          sql`${stockMovements.createdAt} > ${from}`,
          lte(stockMovements.createdAt, nowMs),
        ),
      )
      .groupBy(stockMovements.supplyId),
    db.select().from(supplies),
  ]);
  const days = parseReorderCoverDays(coverRow[0]?.value);
  const consumed = new Map(consumption.map((c) => [c.supplyId, Number(c.net)]));
  const W = REORDER_WINDOW_DAYS;

  const out: (ReorderSuggestion & { ratio: number })[] = [];
  for (const s of all) {
    const net = consumed.get(s.id) ?? 0;
    if (net <= 0) continue;
    const lowCover = s.stockQty * W < days * net;
    const lowStock = s.stockQty <= s.minQty;
    if (!lowCover && !lowStock) continue;
    const need = Math.ceil((net * days) / W);
    const raw = Math.max(need + s.minQty - s.stockQty, 1);
    const step = REORDER_STEP[s.unit];
    out.push({
      supplyId: s.id,
      name: s.name,
      unit: s.unit,
      stockQty: s.stockQty,
      minQty: s.minQty,
      consumedQty: net,
      dailyQty: Math.round((net / W) * 100) / 100,
      coverageDays: Math.floor((s.stockQty * W * 10) / net) / 10,
      targetDays: days,
      suggestedQty: Math.min(Math.ceil(raw / step) * step, MAX_QTY),
      reason: lowCover && lowStock ? "ambos" : lowCover ? "cobertura" : "minimo",
      ratio: (s.stockQty * W) / net,
    });
  }
  out.sort((a, b) => a.ratio - b.ratio || a.name.localeCompare(b.name, "es") || a.supplyId.localeCompare(b.supplyId));
  return out.map((o) => ({
    supplyId: o.supplyId,
    name: o.name,
    unit: o.unit,
    stockQty: o.stockQty,
    minQty: o.minQty,
    consumedQty: o.consumedQty,
    dailyQty: o.dailyQty,
    coverageDays: o.coverageDays,
    targetDays: o.targetDays,
    suggestedQty: o.suggestedQty,
    reason: o.reason,
  }));
}
