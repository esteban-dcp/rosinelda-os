/** Consultas de facturas para listar, ver el detalle e imprimir. Solo lectura. */
import { and, count, desc, eq, gte, lte, type SQL } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import {
  customers,
  invoices,
  paymentAttempts,
  saleItems,
  sales,
  users,
} from "@/lib/db/schema";

type Deps = { db: Db };

export type ListInvoicesParams = {
  /** Epoch ms inclusivo sobre la fecha de emisión. */
  from?: number;
  /** Epoch ms inclusivo sobre la fecha de emisión. */
  to?: number;
  status?: "emitida" | "anulada";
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
  const where = conds.length ? and(...conds) : undefined;

  const limit = Math.min(Math.max(Math.trunc(params.limit) || 1, 1), MAX_LIST_LIMIT);
  const offset = Math.max(Math.trunc(params.offset) || 0, 0);

  const rows = await deps.db
    .select({
      id: invoices.id,
      saleId: invoices.saleId,
      number: invoices.number,
      numberLabel: invoices.numberLabel,
      status: invoices.status,
      createdAt: invoices.createdAt,
      customerName: customers.name,
      totalCents: sales.totalCents,
    })
    .from(invoices)
    .innerJoin(customers, eq(customers.id, invoices.customerId))
    .innerJoin(sales, eq(sales.id, invoices.saleId))
    .where(where)
    .orderBy(desc(invoices.number))
    .limit(limit)
    .offset(offset);

  const [{ total }] = await deps.db.select({ total: count() }).from(invoices).where(where);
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
      baseCents: sale.subtotalCents - sale.discountCents,
      taxCents: sale.taxCents,
      totalCents: sale.totalCents,
      ivaBps: sale.ivaBps,
    },
  };
}
