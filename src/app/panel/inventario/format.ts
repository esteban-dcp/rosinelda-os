import type { MovementType, SupplyStatus } from "@/lib/services/inventory";

/** 1250 -> "1.250". Solo enteros (las cantidades siempre lo son). */
export function formatInt(n: number): string {
  const s = String(Math.abs(Math.trunc(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return n < 0 ? `-${s}` : s;
}

export const formatQty = (n: number, unit: string) => `${formatInt(n)} ${unit}`;

/** Delta con signo explícito: "+250 g" / "−100 g". */
export const formatDelta = (n: number, unit: string) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${formatInt(Math.abs(n))} ${unit}`;

export const STATUS_LABEL: Record<SupplyStatus, string> = { ok: "En stock", bajo: "Bajo mínimo", agotado: "Agotado" };
export const STATUS_ICON: Record<SupplyStatus, string> = { ok: "✓", bajo: "⚠", agotado: "✕" };
export const TYPE_LABEL: Record<MovementType, string> = {
  ingreso: "Ingreso",
  venta: "Venta",
  anulacion: "Anulación",
  ajuste: "Ajuste",
};
export const TYPE_ICON: Record<MovementType, string> = { ingreso: "↓", venta: "↑", anulacion: "↺", ajuste: "±" };
export const UNIT_LABEL = { g: "gramos (g)", ml: "mililitros (ml)", u: "unidades (u)" } as const;
