/**
 * Verificación pública de un comprobante (QR del ticket). Solo lectura y SIN datos personales:
 * no devuelve nombre, documento, correo, cajero, ítems, datos de pago ni el motivo de anulación.
 *
 * El token (`<idFactura>.<firma>`, ver domain/verify-token.ts) se comprueba ANTES de tocar la BD; token
 * inválido y factura inexistente devuelven lo mismo (null) para no revelar cuál falló. El progreso de
 * puntos se DERIVA con los servicios de fidelidad (nunca se guarda) y solo se incluye para un cliente
 * identificado con el programa activo.
 */
import { and, asc, eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { customers, invoices, paymentAttempts, sales } from "@/lib/db/schema";
import { isConsumidorFinal } from "@/lib/domain/loyalty";
import { verifyVerifyToken } from "@/lib/domain/verify-token";
import { getLoyaltyStatus } from "./loyalty";

export type PaymentMethod = "efectivo" | "tarjeta" | "transferencia";

export type PublicLoyalty = {
  /** Compras dentro del ciclo actual (de `every`). */
  cycle: number;
  every: number;
  /** El cliente tiene al menos un helado gratis sin canjear. */
  rewardAvailable: boolean;
};

export type PublicVerification = {
  numberLabel: string;
  createdAt: number;
  totalCents: number;
  /** Métodos con pago aprobado (normalmente uno), sin referencias ni tarjetas. */
  paymentMethods: PaymentMethod[];
  status: "emitida" | "anulada";
  /** Solo la fecha de anulación; el motivo nunca se expone. */
  voidedAt: number | null;
  /** null: Consumidor final, programa desactivado o factura anulada. */
  loyalty: PublicLoyalty | null;
};

export async function getPublicVerification(
  deps: { db: Db },
  token: unknown,
  secret?: string,
): Promise<PublicVerification | null> {
  const invoiceId = verifyVerifyToken(token, secret);
  if (!invoiceId) return null;
  const { db } = deps;

  const [row] = await db
    .select({
      numberLabel: invoices.numberLabel,
      createdAt: invoices.createdAt,
      status: invoices.status,
      voidedAt: invoices.voidedAt,
      saleId: invoices.saleId,
      customerId: invoices.customerId,
      totalCents: sales.totalCents,
      docType: customers.docType,
      docNumber: customers.docNumber,
    })
    .from(invoices)
    .innerJoin(sales, eq(sales.id, invoices.saleId))
    .innerJoin(customers, eq(customers.id, invoices.customerId))
    .where(eq(invoices.id, invoiceId));
  if (!row) return null;

  const paid = await db
    .select({ method: paymentAttempts.method })
    .from(paymentAttempts)
    .where(and(eq(paymentAttempts.saleId, row.saleId), eq(paymentAttempts.status, "aprobado")))
    .orderBy(asc(paymentAttempts.createdAt));
  const paymentMethods = [...new Set(paid.map((p) => p.method))];

  let loyalty: PublicLoyalty | null = null;
  if (row.status === "emitida" && !isConsumidorFinal(row)) {
    const st = await getLoyaltyStatus({ db }, row.customerId);
    if (st.enabled && st.accrues) loyalty = { cycle: st.cycle, every: st.every, rewardAvailable: st.available >= 1 };
  }

  return {
    numberLabel: row.numberLabel,
    createdAt: row.createdAt,
    totalCents: row.totalCents,
    paymentMethods,
    status: row.status,
    voidedAt: row.status === "anulada" ? row.voidedAt : null,
    loyalty,
  };
}
