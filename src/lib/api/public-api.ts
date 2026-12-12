/**
 * Lógica de las rutas de API públicas (solo lectura). Recibe `db` para probarse con una BD
 * temporal; los `route.ts` solo esperan `connection()` (petición, nunca prerender) y delegan aquí.
 * Reutiliza las consultas del sitio público: mismas reglas de visibilidad, sin duplicarlas.
 * CORS cerrado: no se emite `Access-Control-Allow-Origin`, así que solo el mismo origen puede leerlas.
 */
import { sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { formatCents } from "@/lib/domain/money";
import { queryLivePromotions, queryMenu } from "@/lib/services/public-site";
import pkg from "../../../package.json";

export const HEALTH_TIMEOUT_MS = 3000;
const CACHE_PUBLIC = "public, max-age=0, s-maxage=15, stale-while-revalidate=30";
const BASE_HEADERS = { "X-Content-Type-Options": "nosniff" } as const;

export function jsonResponse(body: unknown, status: number, cacheControl: string): Response {
  return Response.json(body, { status, headers: { ...BASE_HEADERS, "Cache-Control": cacheControl } });
}

export const HEALTH_CACHE_OK_MS = 5000;
export const HEALTH_CACHE_FAIL_MS = 1000;
type HealthEntry = { at: number; ok: boolean; latencyMs: number };
// Por conexión: un bucle de peticiones no debe consumir lecturas de Turso (un SELECT 1 cada 5 s como máximo).
const healthCache = new WeakMap<object, HealthEntry>();

/** Ping a la BD (`SELECT 1`) con tope de tiempo y caché en memoria (5 s si ok, 1 s si falla). Sin datos sensibles. */
export async function healthResponse(db: Db, nowMs: number = Date.now(), timeoutMs = HEALTH_TIMEOUT_MS): Promise<Response> {
  let entry = healthCache.get(db);
  if (!entry || nowMs - entry.at < 0 || nowMs - entry.at >= (entry.ok ? HEALTH_CACHE_OK_MS : HEALTH_CACHE_FAIL_MS)) {
    const started = performance.now();
    let ok = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        db.run(sql`SELECT 1`),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error("timeout")), timeoutMs);
        }),
      ]);
      ok = true;
    } catch {
      ok = false;
    } finally {
      clearTimeout(timer);
    }
    entry = { at: nowMs, ok, latencyMs: Math.round(performance.now() - started) };
    healthCache.set(db, entry);
  }
  const body = {
    status: entry.ok ? "ok" : "error",
    version: pkg.version,
    time: new Date(nowMs).toISOString(),
    db: { ok: entry.ok, latencyMs: entry.latencyMs },
  };
  return jsonResponse(body, entry.ok ? 200 : 503, "no-store");
}

export async function menuResponse(db: Db): Promise<Response> {
  const menu = await queryMenu(db);
  const categories = menu.map((c) => ({
    id: c.id,
    name: c.name,
    kind: c.kind,
    products: c.products.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      priceCents: p.priceCents,
      price: formatCents(p.priceCents),
      imageUrl: p.imageUrl,
    })),
  }));
  return jsonResponse({ currency: "USD", categories }, 200, CACHE_PUBLIC);
}

export async function promotionsResponse(db: Db, nowMs: number = Date.now()): Promise<Response> {
  const rows = await queryLivePromotions(db, nowMs);
  const promotions = rows.map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    kind: p.kind,
    // percent: % entero (1-100). fixed: centavos a descontar (+ valor formateado).
    value: p.value,
    valueLabel: p.kind === "percent" ? `${p.value} %` : formatCents(p.value),
    scope: p.scope,
    productName: p.productName,
    categoryName: p.categoryName,
    endsAt: p.endsAt === null ? null : new Date(p.endsAt).toISOString(),
    imageUrl: p.imageUrl,
  }));
  return jsonResponse({ currency: "USD", promotions }, 200, CACHE_PUBLIC);
}
