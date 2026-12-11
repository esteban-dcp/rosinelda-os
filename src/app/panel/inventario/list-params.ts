/** Parseo seguro de la query string de /panel/inventario (pestaña y filtros del historial). */
import { MOVEMENT_TYPES, type MovementType } from "@/lib/services/inventory";

export { dayEndMs, dayStartMs, formatDateTime } from "../facturas/list-params";

export const TABS = ["insumos", "historial", "recetas"] as const;
export type Tab = (typeof TABS)[number];
export const HISTORY_PAGE_SIZE = 20;

export type HistoryFilters = {
  supply: string;
  type: "" | MovementType;
  from: string; // YYYY-MM-DD o ""
  to: string;
  page: number;
};
export type InventoryParams = { tab: Tab; product: string; history: HistoryFilters };

type Raw = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00-05:00`));

export function parseParams(raw: Raw): InventoryParams {
  const tab = first(raw.tab);
  const type = first(raw.type);
  const from = first(raw.from);
  const to = first(raw.to);
  const page = Math.trunc(Number(first(raw.page)));
  return {
    tab: (TABS as readonly string[]).includes(tab) ? (tab as Tab) : "insumos",
    product: first(raw.product).slice(0, 100),
    history: {
      supply: first(raw.supply).slice(0, 100),
      type: (MOVEMENT_TYPES as readonly string[]).includes(type) ? (type as MovementType) : "",
      from: isDay(from) ? from : "",
      to: isDay(to) ? to : "",
      page: Number.isFinite(page) && page >= 1 && page <= 100_000 ? page : 1,
    },
  };
}

export function historyQuery(f: Partial<HistoryFilters>): string {
  const sp = new URLSearchParams({ tab: "historial" });
  if (f.supply) sp.set("supply", f.supply);
  if (f.type) sp.set("type", f.type);
  if (f.from) sp.set("from", f.from);
  if (f.to) sp.set("to", f.to);
  if (f.page && f.page > 1) sp.set("page", String(f.page));
  return `?${sp.toString()}`;
}
