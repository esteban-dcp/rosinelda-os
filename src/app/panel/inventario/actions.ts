"use server";

import { revalidatePath } from "next/cache";
import { assertPermission, ForbiddenError, UnauthorizedError } from "@/lib/auth/guards";
import type { SessionUser } from "@/lib/auth/session-user";
import { db } from "@/lib/db/client";
import {
  adjustStockCore,
  createSupplyCore,
  receiveStockCore,
  setRecipeCore,
  updateSupplyCore,
  type ActionResult,
} from "./inventario-core";
import type { Deps } from "@/lib/services/sales";

/** Autoriza en el servidor ('inventory:edit'), ejecuta el núcleo y refresca las vistas que usan el stock. */
async function run<T>(
  core: (deps: Deps, user: SessionUser | null, raw: unknown) => Promise<ActionResult<T>>,
  input: unknown,
): Promise<ActionResult<T>> {
  let user: SessionUser;
  try {
    user = await assertPermission("inventory:edit");
  } catch (e) {
    if (e instanceof UnauthorizedError) return core({ db }, null, input);
    if (e instanceof ForbiddenError) {
      return { ok: false, status: 403, message: "Solo un administrador puede modificar el inventario." };
    }
    throw e;
  }
  const result = await core({ db }, user, input);
  if (result.ok) {
    revalidatePath("/panel/inventario");
    revalidatePath("/panel/pos");
    revalidatePath("/panel");
  }
  return result;
}

export async function receiveStockAction(input: unknown) {
  return run(receiveStockCore, input);
}
export async function adjustStockAction(input: unknown) {
  return run(adjustStockCore, input);
}
export async function createSupplyAction(input: unknown) {
  return run(createSupplyCore, input);
}
export async function updateSupplyAction(input: unknown) {
  return run(updateSupplyCore, input);
}
export async function setRecipeAction(input: unknown) {
  return run(setRecipeCore, input);
}
