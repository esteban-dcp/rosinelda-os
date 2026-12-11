"use server";

import { revalidatePath } from "next/cache";
import type { Role } from "@/lib/auth/permissions";
import { assertPermission, ForbiddenError, UnauthorizedError } from "@/lib/auth/guards";
import { db } from "@/lib/db/client";
import { runCheckout, runLoyaltyStatus, runLookupCustomer, runSaveCustomer } from "./checkout-core";
import type { CheckoutResult, CustomerResult, LoyaltyResult } from "./types";

function hasManualDiscount(input: unknown): boolean {
  return typeof input === "object" && input !== null && (input as { manualDiscount?: unknown }).manualDiscount != null;
}

const NO_AUTH = "Su sesión no es válida o no tiene permiso para vender. Inicie sesión de nuevo.";

/** Cobra el pedido. Nunca confía en precios ni totales del cliente: createSale recalcula con la BD. */
export async function checkout(input: unknown): Promise<CheckoutResult> {
  let actor: { id: string; role: Role };
  try {
    const user = await assertPermission("sell");
    // Descuento manual: permiso propio; el tope del cajero lo valida createSale con el ajuste y el rol de la BD.
    if (hasManualDiscount(input)) await assertPermission("sale:discount");
    actor = { id: user.id, role: user.role };
  } catch (e) {
    if (e instanceof UnauthorizedError || e instanceof ForbiddenError) {
      return { ok: false, kind: "no_autorizado", message: NO_AUTH };
    }
    throw e;
  }
  const result = await runCheckout({ db }, actor, input);
  if (result.ok) {
    revalidatePath("/panel/pos");
    revalidatePath("/panel/facturas");
    revalidatePath("/panel/inventario");
    revalidatePath("/panel");
  }
  return result;
}

export async function lookupCustomer(docNumber: unknown): Promise<CustomerResult> {
  try {
    await assertPermission("sell");
  } catch (e) {
    if (e instanceof UnauthorizedError || e instanceof ForbiddenError) return { ok: false, message: NO_AUTH };
    throw e;
  }
  return runLookupCustomer({ db }, docNumber);
}

export async function saveCustomer(input: unknown): Promise<CustomerResult> {
  try {
    await assertPermission("sell");
  } catch (e) {
    if (e instanceof UnauthorizedError || e instanceof ForbiddenError) return { ok: false, message: NO_AUTH };
    throw e;
  }
  return runSaveCustomer({ db }, input);
}

/** Progreso de fidelidad del cliente elegido (cualquier usuario que pueda vender). */
export async function loyaltyStatus(customerId: unknown): Promise<LoyaltyResult> {
  try {
    await assertPermission("sell");
  } catch (e) {
    if (e instanceof UnauthorizedError || e instanceof ForbiddenError) return { ok: false, message: NO_AUTH };
    throw e;
  }
  return runLoyaltyStatus({ db }, customerId);
}
