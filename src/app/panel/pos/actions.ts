"use server";

import { revalidatePath } from "next/cache";
import { assertPermission, ForbiddenError, UnauthorizedError } from "@/lib/auth/guards";
import { db } from "@/lib/db/client";
import { runCheckout, runLookupCustomer, runSaveCustomer } from "./checkout-core";
import type { CheckoutResult, CustomerResult } from "./types";

const NO_AUTH = "Su sesión no es válida o no tiene permiso para vender. Inicie sesión de nuevo.";

/** Cobra el pedido. Nunca confía en precios ni totales del cliente: createSale recalcula con la BD. */
export async function checkout(input: unknown): Promise<CheckoutResult> {
  let cashierId: string;
  try {
    cashierId = (await assertPermission("sell")).id;
  } catch (e) {
    if (e instanceof UnauthorizedError || e instanceof ForbiddenError) {
      return { ok: false, kind: "no_autorizado", message: NO_AUTH };
    }
    throw e;
  }
  const result = await runCheckout({ db }, cashierId, input);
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
