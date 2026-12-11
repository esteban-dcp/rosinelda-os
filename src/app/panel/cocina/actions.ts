"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { runAdvanceFulfillment, type AdvanceActionResult } from "./cocina-core";

/** Autorización real en servidor: el usuario y su rol salen de la sesión firmada, nunca del cliente. */
export async function advanceOrderAction(input: unknown): Promise<AdvanceActionResult> {
  const user = await getSession();
  const result = await runAdvanceFulfillment({ db, actor: user ? { id: user.id, role: user.role } : null }, input);
  if (result.ok) revalidatePath("/panel/cocina");
  return result;
}
