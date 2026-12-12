/** Lógica pura de la pantalla de turnos (sin React ni red): validación de la respuesta y diferencias entre lecturas. */

export const POLL_MS = 5_000;
/** Tiempo máximo de espera de cada consulta; pasado esto se muestra "Reconectando…". */
export const FETCH_TIMEOUT_MS = 4_000;
/** Cuánto dura el destello de un pedido que acaba de quedar listo. */
export const FLASH_MS = 6_000;

export type Turn = { numero: number; etiqueta: string; creado: number };
export type TurnsData = { preparando: Turn[]; listos: Turn[]; actualizado: number };

const isTurn = (v: unknown): v is Turn => {
  if (typeof v !== "object" || v === null) return false;
  const t = v as Record<string, unknown>;
  return Number.isSafeInteger(t.numero) && typeof t.etiqueta === "string" && Number.isFinite(t.creado);
};

/** Valida el JSON de /api/public/turnos; null si no tiene la forma esperada (la lista previa se conserva). */
export function parseTurns(json: unknown): TurnsData | null {
  if (typeof json !== "object" || json === null) return null;
  const o = json as Record<string, unknown>;
  if (!Array.isArray(o.preparando) || !Array.isArray(o.listos) || !Number.isFinite(o.actualizado)) return null;
  if (!o.preparando.every(isTurn) || !o.listos.every(isTurn)) return null;
  return {
    preparando: o.preparando.map(({ numero, etiqueta, creado }) => ({ numero, etiqueta, creado })),
    listos: o.listos.map(({ numero, etiqueta, creado }) => ({ numero, etiqueta, creado })),
    actualizado: o.actualizado as number,
  };
}

export type TurnsDiff = {
  /** Pedidos que aparecen por primera vez en "En preparación". */
  nuevos: Turn[];
  /** Pedidos que estaban en preparación y ahora están listos. */
  aListo: Turn[];
};

/** Diferencias respecto a la lectura anterior. Sin lectura previa (primera carga) no hay novedades. */
export function diffTurns(prev: TurnsData | null, next: TurnsData): TurnsDiff {
  if (!prev) return { nuevos: [], aListo: [] };
  const before = new Set(prev.preparando.map((t) => t.numero));
  const known = new Set([...before, ...prev.listos.map((t) => t.numero)]);
  return {
    nuevos: next.preparando.filter((t) => !known.has(t.numero)),
    aListo: next.listos.filter((t) => before.has(t.numero)),
  };
}

/** Texto para el aviso accesible (aria-live="polite"); "" si no hay novedades. */
export function announcement(d: TurnsDiff): string {
  const parts: string[] = [];
  if (d.aListo.length) parts.push(`Listo: ${d.aListo.map((t) => `pedido ${t.etiqueta}`).join(", ")}`);
  if (d.nuevos.length) parts.push(`En preparación: ${d.nuevos.map((t) => `pedido ${t.etiqueta}`).join(", ")}`);
  return parts.join(". ");
}
