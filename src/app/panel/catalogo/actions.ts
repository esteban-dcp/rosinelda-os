"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { revalidatePublicSite } from "@/lib/services/public-site-data";
import {
  runCreateCategory,
  runCreateProduct,
  runRenameCategory,
  runSetProductActive,
  runUpdateProduct,
  type CatalogResult,
} from "./catalog-core";

/** Autorización real en servidor: el rol sale de la sesión firmada, nunca del cliente. */
async function deps() {
  const user = await getSession();
  return { db, role: user?.role ?? null };
}

/** Tras un cambio: panel, POS (precio/estado al instante) y sitio público. */
function refresh(r: CatalogResult): CatalogResult {
  if (r.ok) {
    revalidatePath("/panel/catalogo");
    revalidatePath("/panel/pos");
    revalidatePublicSite();
  }
  return r;
}

export async function createProductAction(input: unknown) {
  return refresh(await runCreateProduct(await deps(), input));
}
export async function updateProductAction(id: unknown, input: unknown) {
  return refresh(await runUpdateProduct(await deps(), id, input));
}
export async function setProductActiveAction(id: unknown, active: unknown) {
  return refresh(await runSetProductActive(await deps(), id, active));
}
export async function createCategoryAction(input: unknown) {
  return refresh(await runCreateCategory(await deps(), input));
}
export async function renameCategoryAction(id: unknown, name: unknown) {
  return refresh(await runRenameCategory(await deps(), id, name));
}
