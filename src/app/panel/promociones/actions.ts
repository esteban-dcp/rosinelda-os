"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { revalidatePublicSite } from "@/lib/services/public-site-data";
import {
  runCreatePromotion,
  runDeletePromotion,
  runSetPromotionActive,
  runUpdatePromotion,
  type PromoResult,
} from "./promociones-core";

/** Autorización real en servidor: el rol sale de la sesión firmada, nunca del cliente. */
async function deps() {
  const user = await getSession();
  return { db, role: user?.role ?? null };
}

/** Tras un cambio: panel, POS (descuento automático al instante) y sitio público. */
function refresh(r: PromoResult): PromoResult {
  if (r.ok) {
    revalidatePath("/panel/promociones");
    revalidatePath("/panel/pos");
    revalidatePublicSite();
  }
  return r;
}

export async function createPromotionAction(input: unknown) {
  return refresh(await runCreatePromotion(await deps(), input));
}
export async function updatePromotionAction(id: unknown, input: unknown) {
  return refresh(await runUpdatePromotion(await deps(), id, input));
}
export async function setPromotionActiveAction(id: unknown, active: unknown) {
  return refresh(await runSetPromotionActive(await deps(), id, active));
}
export async function deletePromotionAction(id: unknown) {
  return refresh(await runDeletePromotion(await deps(), id));
}
