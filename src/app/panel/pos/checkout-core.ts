/** Núcleo de `checkout` y de los clientes, sin dependencias de Next (probable con BD temporal). */
import { z } from "zod";
import { can, type Role } from "@/lib/auth/permissions";
import type { Customer } from "@/lib/services/customers";
import { createCustomer, findCustomerByDoc } from "@/lib/services/customers";
import { DomainError } from "@/lib/domain/errors";
import { getLoyaltyStatus } from "@/lib/services/loyalty";
import { createSale, MAX_LINES, MAX_QTY_PER_LINE, StockInsuficienteError, type Deps } from "@/lib/services/sales";
import type { CheckoutResult, CustomerResult, CustomerView, LoyaltyAfterSale, LoyaltyResult } from "./types";

const paymentSchema = z.discriminatedUnion("method", [
  z.object({ method: z.literal("efectivo"), receivedCents: z.number().int().min(0).max(100_000_000) }),
  z.object({ method: z.literal("tarjeta"), last4: z.string().regex(/^\d{4}$/, "Ingrese solo los últimos 4 dígitos") }),
  z.object({
    method: z.literal("transferencia"),
    reference: z.string().trim().max(60),
    confirmed: z.boolean(),
  }),
]);

/**
 * Descuento manual: solo la forma; los límites (1 a 10000 bps, monto <= base, motivo de 3 a 120
 * caracteres) y el tope del cajero los valida el servidor al vender (createSale).
 */
const manualDiscountSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("percent"), bps: z.number().int().min(1).max(10_000), reason: z.string().max(300) }),
  z.object({ kind: z.literal("amount"), cents: z.number().int().min(1).max(100_000_000), reason: z.string().max(300) }),
]);

/** Canje del premio de fidelidad: solo el producto de la línea; elegibilidad, valor y tope los decide el servidor. */
const loyaltyRedemptionSchema = z.object({ productId: z.string().min(1).max(100) });

/** El cliente solo manda ids y cantidades: precios, descuentos y totales se recalculan en el servidor. */
export const checkoutSchema = z.object({
  lines: z
    .array(
      z.object({
        productId: z.string().min(1).max(100),
        qty: z.number().int().min(1).max(MAX_QTY_PER_LINE),
      }),
    )
    .min(1, "El pedido está vacío")
    .max(MAX_LINES),
  customerId: z.string().min(1).max(100).optional(),
  payment: paymentSchema,
  manualDiscount: manualDiscountSchema.optional(),
  loyaltyRedemption: loyaltyRedemptionSchema.optional(),
  /** UUID por intento de cobro del carrito actual: hace seguro reintentar tras un corte de red. */
  idempotencyKey: z
    .string()
    .regex(/^[A-Za-z0-9-]{16,64}$/, "Clave de cobro inválida. Reabra el cobro e intente de nuevo.")
    .optional(),
});

export type CheckoutInput = z.infer<typeof checkoutSchema>;

/** Quién cobra: viene de la sesión firmada (null = sin sesión). */
export type CheckoutActor = { id: string; role: Role | null | undefined } | null;

export async function runCheckout(deps: Deps, actor: CheckoutActor, raw: unknown): Promise<CheckoutResult> {
  if (!actor?.id || !actor.role) {
    return { ok: false, kind: "no_autorizado", status: 401, message: "Su sesión no es válida. Inicie sesión de nuevo." };
  }
  if (!can(actor.role, "sell")) {
    return { ok: false, kind: "no_autorizado", status: 403, message: "No tiene permiso para vender (sell)." };
  }
  const parsed = checkoutSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      kind: "validacion",
      code: "DATOS_INVALIDOS",
      message: parsed.error.issues[0]?.message ?? "Datos del pedido inválidos.",
    };
  }
  if (parsed.data.manualDiscount && !can(actor.role, "sale:discount")) {
    return { ok: false, kind: "no_autorizado", status: 403, message: "No tiene permiso para aplicar descuentos (sale:discount)." };
  }
  try {
    const r = await createSale(deps, { cashierId: actor.id, ...parsed.data });
    if (!r.ok) return { ok: false, kind: r.status, reason: r.reason, attemptId: r.attemptId };
    const loyalty = await loyaltyAfterSale(deps, r.sale.customerId, parsed.data.loyaltyRedemption !== undefined);
    return {
      ok: true,
      saleId: r.sale.id,
      invoiceId: r.invoice.id,
      invoiceLabel: r.invoice.numberLabel,
      method: parsed.data.payment.method,
      subtotalCents: r.totals.subtotalCents,
      discountCents: r.totals.discountCents,
      promoDiscountCents: r.totals.promoDiscountCents,
      loyaltyDiscountCents: r.totals.loyaltyDiscountCents,
      manualDiscountCents: r.totals.manualDiscountCents,
      manualDiscountReason: r.totals.manualDiscountReason,
      taxCents: r.totals.taxCents,
      totalCents: r.totals.totalCents,
      changeCents: r.changeCents,
      replayed: r.replayed === true,
      loyalty,
    };
  } catch (e) {
    if (e instanceof StockInsuficienteError) {
      return {
        ok: false,
        kind: "sin_stock",
        message: "No hay stock suficiente para este pedido.",
        shortages: e.shortages.map(({ supplyName, unit, needed, available, products }) => ({
          supplyName,
          unit,
          needed,
          available,
          products,
        })),
      };
    }
    if (e instanceof DomainError) return { ok: false, kind: "validacion", code: e.code, message: e.message };
    console.error("checkout falló", e);
    return { ok: false, kind: "error", message: "No se pudo procesar el cobro. Intente de nuevo." };
  }
}

/**
 * Estado de fidelidad tras cobrar (solo para el mensaje de caja). Nunca debe romper un cobro ya hecho:
 * ante cualquier fallo devuelve null. Consumidor final o programa desactivado: null.
 */
async function loyaltyAfterSale(deps: Pick<Deps, "db">, customerId: string, redeemed: boolean): Promise<LoyaltyAfterSale | null> {
  try {
    const s = await getLoyaltyStatus(deps, customerId);
    if (!s.enabled || !s.accrues) return null;
    return {
      purchases: s.purchases,
      every: s.every,
      cycle: s.cycle,
      available: s.available,
      earnedNow: s.purchases > 0 && s.cycle === 0,
      redeemedNow: redeemed,
    };
  } catch {
    return null;
  }
}

/** Estado de fidelidad del cliente elegido en el POS (la tarjeta de progreso). */
export async function runLoyaltyStatus(deps: Pick<Deps, "db">, raw: unknown): Promise<LoyaltyResult> {
  const id = z.string().min(1).max(100).safeParse(raw);
  if (!id.success) return { ok: false, message: "Cliente inválido." };
  try {
    const s = await getLoyaltyStatus(deps, id.data);
    return { ok: true, status: { enabled: s.enabled, accrues: s.accrues, purchases: s.purchases, every: s.every, cycle: s.cycle, earned: s.earned, redeemed: s.redeemed, available: s.available, toNext: s.toNext, capCents: s.capCents } };
  } catch (e) {
    if (e instanceof DomainError) return { ok: false, message: e.message };
    console.error("fidelidad falló", e);
    return { ok: false, message: "No se pudo consultar la fidelidad del cliente." };
  }
}

const docSchema = z.string().trim().min(1).max(20);
const newCustomerSchema = z.object({
  docNumber: docSchema,
  name: z.string().trim().min(1, "El nombre es obligatorio").max(200),
  email: z.string().trim().max(200).optional(),
});

function view(c: Customer): CustomerView {
  return { id: c.id, name: c.name, docType: c.docType, docNumber: c.docNumber, email: c.email };
}

async function guarded(fn: () => Promise<CustomerResult>): Promise<CustomerResult> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof DomainError) return { ok: false, message: e.message };
    console.error("cliente falló", e);
    return { ok: false, message: "No se pudo completar la operación con el cliente." };
  }
}

export function runLookupCustomer(deps: Pick<Deps, "db">, raw: unknown): Promise<CustomerResult> {
  return guarded(async () => {
    const doc = docSchema.safeParse(raw);
    if (!doc.success) return { ok: false, message: "Escriba la cédula o el RUC." };
    const c = await findCustomerByDoc(deps, doc.data);
    return { ok: true, customer: c ? view(c) : null };
  });
}

export function runSaveCustomer(deps: Pick<Deps, "db">, raw: unknown): Promise<CustomerResult> {
  return guarded(async () => {
    const p = newCustomerSchema.safeParse(raw);
    if (!p.success) return { ok: false, message: p.error.issues[0]?.message ?? "Datos del cliente inválidos." };
    return { ok: true, customer: view(await createCustomer(deps, p.data)) };
  });
}
