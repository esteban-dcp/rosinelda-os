"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { revalidatePublicSite } from "@/lib/services/public-site-data";
import { runSaveSettings, type AjustesResult } from "./ajustes-core";

/** Autorización real en servidor: el rol sale de la sesión firmada, nunca del cliente. */
export async function saveSettingsAction(patch: unknown): Promise<AjustesResult> {
  const user = await getSession();
  const r = await runSaveSettings({ db, role: user?.role ?? null, userId: user?.id ?? null }, patch);
  if (r.ok) {
    revalidatePath("/panel/ajustes");
    revalidatePath("/panel/pos");
    revalidatePath("/panel/facturas");
    revalidatePublicSite();
  }
  return r;
}
