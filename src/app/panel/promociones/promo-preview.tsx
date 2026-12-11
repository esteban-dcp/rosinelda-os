import Image from "next/image";
import { formatCents } from "@/components/ui/format";
import { describeDiscount, describeScope, discountExample, formatDateTime, pickExampleProduct } from "./promo-format";
import type { PromoProduct } from "./types";

export type PreviewPromo = {
  id: string;
  name: string;
  description: string;
  kind: "percent" | "fixed";
  value: number;
  scope: "product" | "category" | "all";
  productId: string | null;
  categoryId: string | null;
  scopeName: string | null;
  endsAt: number | null;
  imageUrl: string | null;
};

/** Tarjeta igual a la del sitio público (src/components/site/promotions.tsx). */
export function SitePreview({ promo }: { promo: PreviewPromo }) {
  return (
    <article className="flex flex-col overflow-hidden rounded-lg bg-surface text-ink shadow-2 ring-1 ring-line">
      {promo.imageUrl && (
        <div className="relative aspect-[8/5] w-full bg-surface-2">
          <Image src={promo.imageUrl} alt="" fill sizes="360px" unoptimized className="object-cover" />
        </div>
      )}
      <div className="flex flex-col gap-2 p-4">
        <p className="w-fit rounded-pill bg-accent px-3 py-0.5 text-sm font-bold text-on-accent">
          {promo.kind === "percent" ? `${promo.value}% de descuento` : `${formatCents(promo.value)} menos`}
        </p>
        <h3 className="font-display text-xl font-semibold">{promo.name || "Nombre de la promoción"}</h3>
        <p className="font-semibold text-primary-text">{promo.scope === "all" ? "Todo el menú" : describeScope(promo)}</p>
        {promo.description && <p className="text-muted">{promo.description}</p>}
        {promo.endsAt && <p className="text-sm text-muted">Hasta el {formatDateTime(promo.endsAt)}</p>}
      </div>
    </article>
  );
}

/** "Efecto en el POS": ejemplo de precio con el mismo cálculo que usa la caja. */
export function PosExample({ promo, products, className }: { promo: PreviewPromo; products: PromoProduct[]; className?: string }) {
  const ex = pickExampleProduct(promo, products);
  if (!ex) return <p className={className}>Sin producto de ejemplo para este alcance.</p>;
  const { before, after } = discountExample(promo, ex);
  return (
    <p className={className}>
      {ex.name}: <span className="line-through">{formatCents(before)}</span> →{" "}
      <strong className="text-ink">{formatCents(after)}</strong> ({describeDiscount(promo)})
    </p>
  );
}
