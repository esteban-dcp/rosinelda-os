/** Formato y conversiones puras de promociones (texto legible, fechas en America/Guayaquil). */
import { formatCents } from "@/lib/domain/money";
import { computeTotals } from "@/lib/domain/totals";
import type { PromotionStatus } from "@/lib/services/promotions";

export const TZ = "America/Guayaquil";
/** Ecuador continental no usa horario de verano: UTC-5 fijo todo el año. */
const OFFSET = "-05:00";

type Described = {
  kind: "percent" | "fixed";
  value: number;
  scope: "product" | "category" | "all";
  scopeName: string | null;
};

/** "20 % de descuento" / "$0,50 menos por unidad". */
export function describeDiscount(p: Pick<Described, "kind" | "value">): string {
  return p.kind === "percent"
    ? `${String(p.value).replace(".", ",")} % de descuento`
    : `${formatCents(p.value)} menos por unidad`;
}

export function describeScope(p: Pick<Described, "scope" | "scopeName">): string {
  if (p.scope === "all") return "todo el menú";
  return p.scopeName ?? (p.scope === "product" ? "un producto" : "una categoría");
}

/** "20 % de descuento en Conos" / "$0,50 menos por unidad en Copa Amor". */
export function describePromotion(p: Described): string {
  return `${describeDiscount(p)} en ${describeScope(p)}`;
}

const dateTimeFmt = new Intl.DateTimeFormat("es-EC", { dateStyle: "medium", timeStyle: "short", timeZone: TZ });
export const formatDateTime = (ms: number) => dateTimeFmt.format(new Date(ms));

export function describeValidity(p: { startsAt: number | null; endsAt: number | null }): string {
  if (p.startsAt == null && p.endsAt == null) return "Sin límite de fechas";
  if (p.startsAt != null && p.endsAt != null) return `Del ${formatDateTime(p.startsAt)} al ${formatDateTime(p.endsAt)}`;
  if (p.startsAt != null) return `Desde el ${formatDateTime(p.startsAt)}`;
  return `Hasta el ${formatDateTime(p.endsAt!)}`;
}

export const STATUS_LABEL: Record<PromotionStatus, string> = {
  vigente: "Vigente",
  programada: "Programada",
  vencida: "Vencida",
  inactiva: "Inactiva",
};

/** epoch ms → "YYYY-MM-DDTHH:mm" en hora de Guayaquil (valor de <input type="datetime-local">). */
export function toLocalInput(ms: number | null): string {
  if (ms == null) return "";
  return new Date(ms - 5 * 3_600_000).toISOString().slice(0, 16);
}

/** "YYYY-MM-DDTHH:mm" (hora de Guayaquil) → epoch ms; "" → null; inválido → undefined. */
export function fromLocalInput(s: string): number | null | undefined {
  const v = s.trim();
  if (v === "") return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return undefined;
  const ms = Date.parse(`${v}:00${OFFSET}`);
  return Number.isNaN(ms) ? undefined : ms;
}

export type ExampleProduct = { id: string; name: string; priceCents: number; categoryId: string };

/** Producto de ejemplo al que aplicaría la promoción (null si no hay). */
export function pickExampleProduct(
  p: { scope: "product" | "category" | "all"; productId: string | null; categoryId: string | null },
  products: ExampleProduct[],
): ExampleProduct | null {
  const pool = products.filter((x) => x.priceCents > 0);
  if (p.scope === "product") return pool.find((x) => x.id === p.productId) ?? null;
  if (p.scope === "category") return pool.find((x) => x.categoryId === p.categoryId) ?? null;
  return pool[0] ?? null;
}

/** Ejemplo de precio con el MISMO cálculo del POS (computeTotals), sin IVA, 1 unidad. */
export function discountExample(
  p: { id: string; name: string; kind: "percent" | "fixed"; value: number; scope: "product" | "category" | "all"; productId: string | null; categoryId: string | null },
  example: ExampleProduct,
): { before: number; after: number; discount: number } {
  const t = computeTotals(
    [{ productId: example.id, categoryId: example.categoryId, name: example.name, unitPriceCents: example.priceCents, qty: 1 }],
    [
      {
        id: p.id || "x",
        name: p.name,
        kind: p.kind,
        value: p.value,
        scope: p.scope,
        productId: p.productId ?? undefined,
        categoryId: p.categoryId ?? undefined,
        active: true,
      },
    ],
    0,
    0,
  );
  return { before: t.subtotalCents, after: t.baseCents, discount: t.discountCents };
}
