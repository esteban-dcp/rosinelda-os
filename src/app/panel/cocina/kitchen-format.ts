/** Utilidades puras de la pantalla de cocina (urgencia, textos de tiempo, hora local). */
import type { FulfillmentStatus } from "@/lib/services/kitchen";

/** Refresco automático del tablero. */
export const REFRESH_MS = 5_000;

/** A partir de cuántos minutos un pedido pasa a "atención" y a "demorado". */
export const WARN_MINUTES = 5;
export const LATE_MINUTES = 10;

export type Urgency = "ok" | "warn" | "late";

export function urgencyOf(minutes: number): Urgency {
  if (minutes >= LATE_MINUTES) return "late";
  if (minutes >= WARN_MINUTES) return "warn";
  return "ok";
}

export const URGENCY_LABEL: Record<Urgency, string> = {
  ok: "A tiempo",
  warn: "Atención",
  late: "Demorado",
};

/** Minutos desde el cobro: "Recién" (<1 min) o "12 min". */
export function formatMinutes(minutes: number): string {
  return minutes < 1 ? "Recién" : `${minutes} min`;
}

/** "Actualizado hace N s" a partir de los milisegundos desde la última carga. */
export function formatUpdatedAgo(elapsedMs: number): string {
  const s = Math.max(0, Math.floor(elapsedMs / 1000));
  if (s < 5) return "Actualizado ahora";
  if (s < 60) return `Actualizado hace ${s} s`;
  return `Actualizado hace ${Math.floor(s / 60)} min`;
}

const TIME = new Intl.DateTimeFormat("es-EC", {
  timeZone: "America/Guayaquil",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Hora local de Ecuador ("14:05"), igual en servidor y cliente. */
export const formatClock = (ms: number): string => TIME.format(new Date(ms));

/** Texto del botón primario según el estado actual; null si no hay siguiente paso. */
export const ADVANCE: Record<FulfillmentStatus, { to: FulfillmentStatus; label: string } | null> = {
  en_preparacion: { to: "lista", label: "Marcar listo" },
  lista: { to: "entregada", label: "Marcar entregado" },
  entregada: null,
};

/** Ids que están en `next` y no en `prev` (para anunciar pedidos nuevos). */
export function newIds(prev: ReadonlySet<string>, next: readonly string[]): string[] {
  return next.filter((id) => !prev.has(id));
}
