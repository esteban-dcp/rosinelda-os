/**
 * GET /api/public/turnos: pedidos en preparación y listos para la pantalla de la TV. Solo lectura, sin
 * sesión, SOLO números de pedido. Protegido con un límite simple en memoria por IP y un caché de 2 s del
 * resultado (varias pantallas abiertas comparten una sola lectura). Nunca cacheable por el navegador/CDN.
 */
import type { Db } from "@/lib/db/client";
import { listPublicTurns, type PublicTurns } from "@/lib/services/kitchen";

export const RATE_LIMIT_MAX = 120; // por IP y ventana (la pantalla consulta 12 veces por minuto)
export const RATE_LIMIT_WINDOW_MS = 60_000;
export const CACHE_MS = 2_000;

const HEADERS = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } as const;

/** Límite de ventana fija en memoria (por instancia). Devuelve segundos de espera si se excede, o 0. */
export function createRateLimiter(max: number, windowMs: number) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (key: string, nowMs: number): number => {
    if (hits.size > 2000) for (const [k, v] of hits) if (v.resetAt <= nowMs) hits.delete(k);
    const h = hits.get(key);
    if (!h || h.resetAt <= nowMs) {
      hits.set(key, { count: 1, resetAt: nowMs + windowMs });
      return 0;
    }
    h.count += 1;
    return h.count > max ? Math.max(1, Math.ceil((h.resetAt - nowMs) / 1000)) : 0;
  };
}

export function clientKey(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip")?.trim() || "anon";
}

export function createTurnosHandler(deps: { db: Db; now?: () => number; max?: number; windowMs?: number; cacheMs?: number }) {
  const now = deps.now ?? Date.now;
  const limited = createRateLimiter(deps.max ?? RATE_LIMIT_MAX, deps.windowMs ?? RATE_LIMIT_WINDOW_MS);
  const cacheMs = deps.cacheMs ?? CACHE_MS;
  let cached: { at: number; data: PublicTurns } | null = null;

  return async function GET(req: Request): Promise<Response> {
    const t = now();
    const wait = limited(clientKey(req.headers), t);
    if (wait > 0) {
      return Response.json({ error: "Demasiadas solicitudes" }, { status: 429, headers: { ...HEADERS, "Retry-After": String(wait) } });
    }
    try {
      if (!cached || t - cached.at >= cacheMs || t < cached.at) {
        cached = { at: t, data: await listPublicTurns({ db: deps.db, now: () => t }) };
      }
      return Response.json(cached.data, { headers: HEADERS });
    } catch {
      return Response.json({ error: "No disponible" }, { status: 503, headers: HEADERS });
    }
  };
}
