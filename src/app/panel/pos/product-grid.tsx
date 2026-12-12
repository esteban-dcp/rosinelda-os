"use client";

import Image from "next/image";
import { ProductVisual } from "@/components/product-visual";
import { formatCents } from "@/components/ui/format";
import { cn } from "@/components/ui/cn";
import { PlusIcon } from "@/components/ui/icons";
import type { PosProduct } from "@/lib/services/pos-catalog";
import { maxQtyFor, stockBadge } from "./cart";

export function ProductGrid({
  products,
  qtyInCart,
  kindOf,
  onAdd,
  featuredId = null,
}: {
  products: PosProduct[];
  qtyInCart: ReadonlyMap<string, number>;
  /** Tipo de categoría del producto (para elegir su ilustración si no tiene foto). */
  kindOf: (p: PosProduct) => string | undefined;
  onAdd: (p: PosProduct, from: HTMLElement) => void;
  /** Sabor del día: lleva el distintivo "Helado del día" en su ficha. */
  featuredId?: string | null;
}) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
      {products.map((p, i) => {
        const badge = stockBadge(p);
        const inCart = qtyInCart.get(p.id) ?? 0;
        const atMax = inCart >= maxQtyFor(p);
        const disabled = atMax;
        const featured = p.id === featuredId;
        return (
          <li key={p.id}>
            <button
              type="button"
              disabled={disabled}
              onClick={(e) => onAdd(p, e.currentTarget)}
              aria-label={`Agregar ${p.name}, ${formatCents(p.priceCents)}${badge ? `, ${badge.label}` : ""}${featured ? ", helado del día" : ""}${inCart ? `, ${inCart} en el pedido` : ""}`}
              className={cn(
                "press group relative flex h-full min-h-44 w-full flex-col overflow-hidden rounded-[1.4rem] border-2 bg-surface text-left shadow-1 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus enabled:hover:-translate-y-0.5 enabled:hover:shadow-lift disabled:cursor-not-allowed disabled:opacity-80 disabled:[&_img]:grayscale",
                inCart > 0 ? "border-primary-brand" : "border-transparent",
              )}
            >
              <div className="relative aspect-4/3 w-full overflow-hidden bg-surface-2">
                {p.imageUrl ? (
                  <Image
                    src={p.imageUrl}
                    alt=""
                    fill
                    loading={i < 20 ? "eager" : undefined}
                    sizes="(min-width: 1280px) 27vw, (min-width: 640px) 38vw, 60vw"
                    quality={85}
                    className="object-cover transition-transform duration-[var(--dur-4)] ease-[var(--e-out)] group-enabled:group-hover:scale-[1.06] motion-reduce:transition-none"
                  />
                ) : (
                  <ProductVisual
                    name={p.name}
                    categoryKind={kindOf(p)}
                    className="absolute inset-0 m-auto size-[78%] transition-transform duration-[var(--dur-3)] ease-[var(--e-bouncy)] group-enabled:group-hover:-rotate-3 group-enabled:group-hover:scale-105 motion-reduce:transition-none"
                  />
                )}
                {inCart > 0 && (
                  <span
                    key={inCart}
                    aria-hidden
                    className="vp-pop absolute right-2 top-2 inline-flex min-w-9 items-center justify-center rounded-pill bg-primary px-2.5 py-1 font-display text-base font-bold text-on-primary shadow-2"
                    data-num
                  >
                    ×{inCart}
                  </span>
                )}
              </div>
              <div className="flex flex-1 items-end justify-between gap-2 p-3">
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-base font-semibold leading-tight text-ink">{p.name}</span>
                  <span className="font-display text-xl font-bold text-primary-text" data-num>
                    {formatCents(p.priceCents)}
                  </span>
                </span>
                <span
                  aria-hidden
                  className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-1-soft text-primary-text transition-transform duration-[var(--dur-2)] ease-[var(--e-bouncy)] group-enabled:group-hover:rotate-90 group-enabled:group-hover:bg-primary group-enabled:group-hover:text-on-primary motion-reduce:transition-none"
                >
                  <PlusIcon width={20} height={20} />
                </span>
              </div>
              {/* Después del nombre y el precio (con espacio): el texto visible sigue el orden del aria-label. */}
              {badge && " "}
              {badge && (
                <span
                  className={cn(
                    "absolute left-2 top-2 rounded-pill px-2.5 py-1 text-sm font-bold shadow-1",
                    badge.kind === "agotado" ? "bg-error-bg text-error" : "bg-warning-bg text-warning",
                  )}
                >
                  {badge.label}
                </span>
              )}
              {/* Distintivo del sabor del día: también después del nombre y el precio (orden del aria-label). */}
              {featured && " "}
              {featured && (
                <span className={cn("absolute left-2 rounded-pill bg-accent px-2.5 py-1 text-xs font-bold text-on-accent shadow-1", badge ? "top-12" : "top-2")}>
                  Helado del día
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
