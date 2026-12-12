/** Consultas de facturas para listar, ver el detalle e imprimir. Solo lectura. */
import { and, count, desc, eq, gte, inArray, lte, or, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import {
  customers,
  invoices,
  loyaltyRedemptions,
  paymentAttempts,
  saleItems,
  sales,
  settings,
  users,
} from "@/lib/db/schema";

type Deps = { db: Db };

export type ListInvoicesParams = {
  /** Epoch ms inclusivo sobre la fecha de emisión. */
  from?: number;
  /** Epoch ms inclusivo sobre la fecha de emisión. */
  to?: number;
  status?: "emitida" | "anulada";
  /** Texto libre: coincide con número de factura, nombre o documento del cliente. */
  q?: string;
  limit: number;
  offset: number;
};

export type InvoiceListRow = {
  id: string;
  saleId: string;
  number: number;
  numberLabel: string;
  status: "emitida" | "anulada";
  createdAt: number;
  customerName: string;
  customerDoc: string;
  paymentMethod: "efectivo" | "tarjeta" | "transferencia" | null;
  totalCents: number;
};

export const MAX_LIST_LIMIT = 200;

/** Más recientes primero. `total` = coincidencias sin paginar. */
export async function listInvoices(
  deps: Deps,
  params: ListInvoicesParams,
): Promise<{ rows: InvoiceListRow[]; total: number }> {
  const conds: SQL[] = [];
  if (params.from !== undefined) conds.push(gte(invoices.createdAt, params.from));
  if (params.to !== undefined) conds.push(lte(invoices.createdAt, params.to));
  if (params.status) conds.push(eq(invoices.status, params.status));
  const q = params.q?.trim().slice(0, 100);
  if (q) {
    const pat = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
    conds.push(
      or(
        sql`${invoices.numberLabel} LIKE ${pat} ESCAPE '\\'`,
        sql`${customers.name} LIKE ${pat} ESCAPE '\\'`,
        sql`${customers.docNumber} LIKE ${pat} ESCAPE '\\'`,
      )!,
    );
  }
  const where = conds.length ? and(...conds) : undefined;

  const limit = Math.min(Math.max(Math.trunc(params.limit) || 1, 1), MAX_LIST_LIMIT);
  const offset = Math.max(Math.trunc(params.offset) || 0, 0);

  // Página y total son independientes: se piden a la vez (un solo viaje a Turso en vez de dos).
  const rowsQ = deps.db
    .select({
      id: invoices.id,
      saleId: invoices.saleId,
      number: invoices.number,
      numberLabel: invoices.numberLabel,
      status: invoices.status,
      createdAt: invoices.createdAt,
      customerName: customers.name,
      customerDoc: customers.docNumber,
      paymentMethod: sql<InvoiceListRow["paymentMethod"]>`(SELECT ${paymentAttempts.method} FROM ${paymentAttempts} WHERE ${paymentAttempts.saleId} = ${invoices.saleId} AND ${paymentAttempts.status} = 'aprobado' ORDER BY ${paymentAttempts.createdAt} LIMIT 1)`,
      totalCents: sales.totalCents,
    })
    .from(invoices)
    .innerJoin(customers, eq(customers.id, invoices.customerId))
    .innerJoin(sales, eq(sales.id, invoices.saleId))
    .where(where)
    .orderBy(desc(invoices.number))
    .limit(limit)
    .offset(offset);
  const totalQ = deps.db
    .select({ total: count() })
    .from(invoices)
    .innerJoin(customers, eq(customers.id, invoices.customerId))
    .where(where);

  const [rows, [{ total }]] = await Promise.all([rowsQ, totalQ]);
  return { rows, total };
}

/** Factura completa para consultar/imprimir; null si no existe. */
export async function getInvoiceDetail(deps: Deps, id: string) {
  const { db } = deps;
  const [invoice] = await db.select().from(invoices).where(eq(invoices.id, id));
  if (!invoice) return null;

  const [sale] = await db.select().from(sales).where(eq(sales.id, invoice.saleId));
  const [customer] = await db.select().from(customers).where(eq(customers.id, invoice.customerId));
  const [cashier] = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(eq(users.id, sale.cashierId));
  const items = await db
    .select()
    .from(saleItems)
    .where(eq(saleItems.saleId, sale.id))
    .orderBy(saleItems.createdAt, saleItems.name);
  // Premio de fidelidad (helado gratis) de esta venta, si lo hubo; su valor ya está dentro del descuento total.
  const [redemption] = await db
    .select({ productId: loyaltyRedemptions.productId, discountCents: loyaltyRedemptions.discountCents })
    .from(loyaltyRedemptions)
    .where(eq(loyaltyRedemptions.saleId, sale.id));
  const payments = await db
    .select()
    .from(paymentAttempts)
    .where(eq(paymentAttempts.saleId, sale.id))
    .orderBy(paymentAttempts.createdAt);

  return {
    invoice,
    customer,
    cashier,
    sale,
    items,
    payments,
    totals: {
      subtotalCents: sale.subtotalCents,
      discountCents: sale.discountCents,
      /** Partes del descuento total: promociones + premio de fidelidad + manual (discountCents = suma). */
      promoDiscountCents: sale.discountCents - sale.manualDiscountCents - (redemption?.discountCents ?? 0),
      loyaltyDiscountCents: redemption?.discountCents ?? 0,
      loyaltyProductId: redemption?.productId ?? null,
      manualDiscountCents: sale.manualDiscountCents,
      manualDiscountBps: sale.manualDiscountBps,
      manualDiscountReason: sale.manualDiscountReason,
      baseCents: sale.subtotalCents - sale.discountCents,
      taxCents: sale.taxCents,
      totalCents: sale.totalCents,
      ivaBps: sale.ivaBps,
    },
  };
}

const ISSUER_KEYS = ["business_legal_name", "business_name", "business_ruc", "address", "phone"] as const;

/** Datos del emisor (ficticios) para el encabezado de la factura; nunca públicos. */
export async function getIssuerInfo(deps: Deps) {
  const rows = await deps.db.select().from(settings).where(inArray(settings.key, [...ISSUER_KEYS]));
  const get = (k: (typeof ISSUER_KEYS)[number]) => rows.find((r) => r.key === k)?.value ?? "";
  return {
    legalName: get("business_legal_name") || get("business_name") || "La Rosinelda",
    ruc: get("business_ruc"),
    address: get("address"),
    phone: get("phone"),
  };
}

/** Nombre del usuario que anuló la factura (null si no hay). */
export async function getUserName(deps: Deps, userId: string | null): Promise<string | null> {
  if (!userId) return null;
  const [u] = await deps.db.select({ name: users.name }).from(users).where(eq(users.id, userId));
  return u?.name ?? null;
}
