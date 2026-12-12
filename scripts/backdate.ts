/** Fechas de referencia compartidas por scripts/seed.ts y scripts/demo-sales.ts (sin efectos al importar). */
import { dayRangeGuayaquil } from "../src/lib/services/dashboard";

/** Días de antigüedad del "Stock inicial" recomendados cuando luego se genera el historial demo (14 días). */
export const RECOMMENDED_BACKDATE_DAYS = 15;
/** Hora local de Guayaquil a la que se registra el stock inicial (antes de abrir, 9:00). */
const STOCK_HOUR_MS = 8 * 3_600_000;

/** Instante del "Stock inicial": 8:00 de Guayaquil, `backdateDays` días atrás; con 0 es `nowMs` (como antes). */
export function initialStockAt(nowMs: number, backdateDays: number): number {
  if (backdateDays <= 0) return nowMs;
  return dayRangeGuayaquil(nowMs - backdateDays * 86_400_000).from + STOCK_HOUR_MS;
}
