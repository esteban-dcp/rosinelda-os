/**
 * Lectura del sitio público en tiempo de petición + revalidación.
 *
 * Mecanismo (Next 16 con `cacheComponents`): `export const dynamic = 'force-dynamic'` NO es
 * válido con Cache Components. Estas lecturas esperan `connection()`, así que nunca se
 * prerenderizan ni se cachean en el servidor: cada visita lee la BD y el panel se refleja de
 * inmediato (el shell estático con esqueletos se sirve al instante y los datos llegan por
 * streaming dentro de <Suspense>). Además evita tocar la BD durante `next build`.
 * `revalidatePublicSite()` queda como gancho para el panel: invalida la ruta pública para que
 * el caché de navegación del cliente no muestre datos viejos, y cubrirá cualquier caché que se
 * añada después. Llamarlo desde Server Actions/Route Handlers tras editar catálogo/promos.
 */
import { cache } from "react";
import { connection } from "next/server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db/client";
import { queryIceCreamOfTheDay, queryLivePromotions, queryMenu, querySettings } from "./public-site";

// `cache` de React deduplica dentro de una misma petición (página + pie leen una sola vez).
export const getPublicSettings = cache(async () => {
  await connection();
  return querySettings(db);
});

export const getPublicMenu = cache(async () => {
  await connection();
  return queryMenu(db);
});

export const getLivePromotions = cache(async () => {
  await connection();
  return queryLivePromotions(db);
});

/** Dato opcional del hero: null si no hay ventas de sabores en los últimos 7 días. */
export const getIceCreamOfTheDayName = cache(async () => {
  await connection();
  return queryIceCreamOfTheDay(db, Date.now());
});

/** Llamar tras crear/editar/borrar productos, categorías, promociones o ajustes públicos. */
export function revalidatePublicSite(): void {
  revalidatePath("/");
}
