"use server";

import { revalidatePath } from "next/cache";
import { assertPermission, ForbiddenError, UnauthorizedError } from "@/lib/auth/guards";
import { db } from "@/lib/db/client";
import { voidInvoiceCore, type VoidResult } from "./void-core";

/** Anula una factura (solo admin: 'invoice:void', verificado aquí en el servidor) y repone el stock. */
export async function voidInvoiceAction(input: unknown): Promise<VoidResult> {
  let user;
  try {
    user = await assertPermission("invoice:void");
  } catch (e) {
    if (e instanceof UnauthorizedError) return voidInvoiceCore({ db }, null, input);
    if (e instanceof ForbiddenError) {
      return { ok: false, status: 403, message: "Solo un administrador puede anular facturas." };
    }
    throw e;
  }
  const result = await voidInvoiceCore({ db }, user, input);
  if (result.ok) {
    revalidatePath("/panel/facturas");
    revalidatePath(`/panel/facturas/${result.invoiceId}`);
    revalidatePath("/panel/inventario");
    revalidatePath("/panel");
  }
  return result;
}
