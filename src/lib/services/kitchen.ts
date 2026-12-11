/**
 * Pantalla de cocina: estado de preparación de cada venta (en_preparacion -> lista -> entregada).
 *
 * - `listKitchenOrders` es solo lectura: ventas completadas aún sin entregar + las entregadas hace poco
 *   (contexto). Las anuladas nunca aparecen y conservan el estado que tenían.
 * - `advanceFulfillment` solo avanza UN paso hacia adelante (no retrocede ni salta). Pedir el estado en
 *   el que ya está la venta (doble clic) devuelve ok sin escribir. El UPDATE es condicional al estado
 *   anterior, así que dos cocinas avanzando a la vez no se pisan.
 * - No toca dinero, stock ni facturas.
 */
import { and, asc, eq, inArray, ne, or, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { customers, invoices, saleItems, sales } from "@/lib/db/schema";
import { can, type Role } from "@/lib/auth/permissions";
import { DomainError } from "@/lib/domain/errors";

type Deps = { db: Db; now?: () => number };

export const FULFILLMENT_STATUSES = ["en_preparacion", "lista", "entregada"] as const;
export type FulfillmentStatus = (typeof FULFILLMENT_STATUSES)[number];

/** Ventana de "entregados recientes" que se muestra como contexto. */
export const RECENT_DELIVERED_MS = 30 * 60_000;
/** Tope de tarjetas entregadas en pantalla. */
export const RECENT_DELIVERED_MAX = 20;

/** Estado desde el que se llega a cada destino (único paso válido). */
const PREVIOUS: Partial<Record<FulfillmentStatus, FulfillmentStatus>> = {
  lista: "en_preparacion",
  entregada: "lista",
};

export const isFulfillmentStatus = (v: unknown): v is FulfillmentStatus =>
  typeof v === "string" && (FULFILLMENT_STATUSES as readonly string[]).includes(v);

export type KitchenItem = { name: string; qty: number };

export type KitchenOrder = {
  saleId: string;
  /** Número de factura completo ("001-001-000000123"); null si la venta no tiene factura. */
  invoiceLabel: string | null;
  /** Número corto para cantar el pedido ("#123"). */
  shortLabel: string;
  customerName: string;
  status: FulfillmentStatus;
  createdAt: number;
  /** Último cambio de estado (epoch ms); null si nunca cambió. */
  updatedAt: number | null;
  /** Minutos enteros desde que se cobró el pedido. */
  minutes: number;
  /** Ítems agrupados por nombre (los componentes del armador de helados quedan en una sola tarjeta). */
  items: KitchenItem[];
};

export type KitchenBoard = {
  nowMs: number;
  enPreparacion: KitchenOrder[];
  listas: KitchenOrder[];
  entregadas: KitchenOrder[];
};

/** Más antiguos primero en preparación y listos; entregados, los más recientes primero. */
export async function listKitchenOrders(deps: Deps): Promise<KitchenBoard> {
  const { db } = deps;
  const nowMs = (deps.now ?? Date.now)();
  const since = nowMs - RECENT_DELIVERED_MS;
  // Las ventas previas a la migración no tienen fulfillment_updated_at: cuenta su fecha de creación.
  const deliveredAt = sql<number>`COALESCE(${sales.fulfillmentUpdatedAt}, ${sales.createdAt})`;

  const rows = await db
    .select({
      saleId: sales.id,
      status: sales.fulfillmentStatus,
      createdAt: sales.createdAt,
      updatedAt: sales.fulfillmentUpdatedAt,
      customerName: customers.name,
      number: invoices.number,
      numberLabel: invoices.numberLabel,
    })
    .from(sales)
    .innerJoin(customers, eq(customers.id, sales.customerId))
    .leftJoin(invoices, eq(invoices.saleId, sales.id))
    .where(
      and(
        eq(sales.status, "completada"),
        or(ne(sales.fulfillmentStatus, "entregada"), sql`${deliveredAt} >= ${since}`),
      ),
    )
    .orderBy(asc(sales.createdAt), asc(sales.id));

  const ids = rows.map((r) => r.saleId);
  const itemRows = ids.length
    ? await db
        .select({ saleId: saleItems.saleId, name: saleItems.name, qty: saleItems.qty })
        .from(saleItems)
        .where(inArray(saleItems.saleId, ids))
        .orderBy(asc(saleItems.createdAt), asc(saleItems.name))
    : [];
  const bySale = new Map<string, Map<string, number>>();
  for (const it of itemRows) {
    const m = bySale.get(it.saleId) ?? new Map<string, number>();
    m.set(it.name, (m.get(it.name) ?? 0) + it.qty);
    bySale.set(it.saleId, m);
  }

  const orders: KitchenOrder[] = rows.map((r) => ({
    saleId: r.saleId,
    invoiceLabel: r.numberLabel,
    shortLabel: r.number != null ? `#${r.number}` : "#—",
    customerName: r.customerName,
    status: r.status,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    minutes: Math.max(0, Math.floor((nowMs - r.createdAt) / 60_000)),
    items: [...(bySale.get(r.saleId) ?? [])].map(([name, qty]) => ({ name, qty })),
  }));

  const delivered = orders
    .filter((o) => o.status === "entregada")
    .sort((a, b) => (b.updatedAt ?? b.createdAt) - (a.updatedAt ?? a.createdAt))
    .slice(0, RECENT_DELIVERED_MAX);
  return {
    nowMs,
    enPreparacion: orders.filter((o) => o.status === "en_preparacion"),
    listas: orders.filter((o) => o.status === "lista"),
    entregadas: delivered,
  };
}

export type AdvanceResult = {
  saleId: string;
  status: FulfillmentStatus;
  /** false si ya estaba en el estado pedido (doble clic o carrera): no se escribió nada. */
  changed: boolean;
};

/**
 * Avanza la venta al estado `to` (solo el paso siguiente). Errores de dominio:
 * SIN_PERMISO, DATOS_INVALIDOS, VENTA_NO_ENCONTRADA, VENTA_ANULADA, TRANSICION_INVALIDA.
 */
export async function advanceFulfillment(
  deps: Deps,
  input: { saleId: string; to: FulfillmentStatus },
  actor: { id: string; role: Role },
): Promise<AdvanceResult> {
  if (!can(actor.role, "kitchen:update")) {
    throw new DomainError("SIN_PERMISO", "No tiene permiso para actualizar pedidos de cocina.");
  }
  if (typeof input.saleId !== "string" || !input.saleId || !isFulfillmentStatus(input.to)) {
    throw new DomainError("DATOS_INVALIDOS", "Pedido o estado inválido.");
  }
  const { db } = deps;
  const now = (deps.now ?? Date.now)();

  const read = async () => {
    const [s] = await db
      .select({ status: sales.status, fulfillment: sales.fulfillmentStatus })
      .from(sales)
      .where(eq(sales.id, input.saleId));
    return s;
  };

  const sale = await read();
  if (!sale) throw new DomainError("VENTA_NO_ENCONTRADA", "El pedido ya no existe.");
  if (sale.status === "anulada") {
    throw new DomainError("VENTA_ANULADA", "Este pedido fue anulado y ya no está en cocina.");
  }
  if (sale.fulfillment === input.to) return { saleId: input.saleId, status: input.to, changed: false };

  const from = PREVIOUS[input.to];
  const invalid = () =>
    new DomainError("TRANSICION_INVALIDA", "El pedido solo avanza un paso: en preparación, listo, entregado.");
  if (!from || sale.fulfillment !== from) throw invalid();

  // Condicional al estado anterior y a que siga completada: una carrera no pisa otro cambio ni una anulación.
  const updated = await db
    .update(sales)
    .set({ fulfillmentStatus: input.to, fulfillmentUpdatedAt: now })
    .where(and(eq(sales.id, input.saleId), eq(sales.status, "completada"), eq(sales.fulfillmentStatus, from)))
    .returning({ id: sales.id });
  if (updated.length) return { saleId: input.saleId, status: input.to, changed: true };

  // Perdió la carrera: relee para responder con coherencia.
  const again = await read();
  if (!again) throw new DomainError("VENTA_NO_ENCONTRADA", "El pedido ya no existe.");
  if (again.status === "anulada") throw new DomainError("VENTA_ANULADA", "Este pedido fue anulado y ya no está en cocina.");
  if (again.fulfillment === input.to) return { saleId: input.saleId, status: input.to, changed: false };
  throw invalid();
}
