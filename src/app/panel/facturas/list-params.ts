/** Parseo seguro de los filtros de la lista (query string) y utilidades de formato. */

export const PAGE_SIZE = 20;
const TZ = "America/Guayaquil"; // UTC-5 todo el año (sin horario de verano)

export type ListFilters = {
  q: string;
  from: string; // YYYY-MM-DD o ""
  to: string;
  status: "" | "emitida" | "anulada";
  page: number;
};

type Raw = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00-05:00`));

export function parseFilters(raw: Raw): ListFilters {
  const from = first(raw.from);
  const to = first(raw.to);
  const status = first(raw.status);
  const page = Math.trunc(Number(first(raw.page)));
  return {
    q: first(raw.q).trim().slice(0, 100),
    from: isDay(from) ? from : "",
    to: isDay(to) ? to : "",
    status: status === "emitida" || status === "anulada" ? status : "",
    page: Number.isFinite(page) && page >= 1 && page <= 100_000 ? page : 1,
  };
}

/** Rango [inicio del día, fin del día] en hora de Guayaquil, como epoch ms. */
export function dayStartMs(day: string): number {
  return Date.parse(`${day}T00:00:00.000-05:00`);
}
export function dayEndMs(day: string): number {
  return Date.parse(`${day}T23:59:59.999-05:00`);
}

export function toQueryString(f: Partial<ListFilters>): string {
  const sp = new URLSearchParams();
  if (f.q) sp.set("q", f.q);
  if (f.from) sp.set("from", f.from);
  if (f.to) sp.set("to", f.to);
  if (f.status) sp.set("status", f.status);
  if (f.page && f.page > 1) sp.set("page", String(f.page));
  const s = sp.toString();
  return s ? `?${s}` : "";
}

const dateTime = new Intl.DateTimeFormat("es-EC", {
  timeZone: TZ,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
export const formatDateTime = (ms: number) => dateTime.format(new Date(ms));

export const PAYMENT_LABEL = { efectivo: "Efectivo", tarjeta: "Tarjeta", transferencia: "Transferencia" } as const;
