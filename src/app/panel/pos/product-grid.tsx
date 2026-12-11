"use client";

import Image from "next/image";
import { formatCents } from "@/components/ui/format";
import { cn } from "@/components/ui/cn";
import type { PosProduct } from "@/lib/services/pos-catalog";
import { maxQtyFor, stockBadge } from "./cart";

export function ProductGrid({
  products,
  qtyInCart,
  onAdd,
}: {
  products: PosProduct[];
  qtyInCart: ReadonlyMap<string, number>;
  onAdd: (p: PosProduct) => void;
}) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
      {products.map((p) => {
        const badge = stockBadge(p);
        const inCart = qtyInCart.get(p.id) ?? 0;
        const atMax = inCart >= maxQtyFor(p);
        const disabled = atMax;
        return (
          <li key={p.id}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onAdd(p)}
              aria-label={`Agregar ${p.name}, ${formatCents(p.priceCents)}${badge ? `, ${badge.label}` : ""}${inCart ? `, ${inCart} en el pedido` : ""}`}
              className={cn(
                "relative flex h-full min-h-44 w-full flex-col overflow-hidden rounded-lg border border-line bg-surface text-left shadow-1 transition active:scale-[0.98] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus enabled:hover:shadow-2 disabled:cursor-not-allowed disabled:opacity-60",
                inCart > 0 && "border-primary ring-2 ring-primary",
              )}
            >
              <div className="relative aspect-4/3 w-full bg-surface-2">
                {p.imageUrl ? (
                  <Image
                    src={p.imageUrl}
                    alt=""
                    fill
                    sizes="(min-width: 1280px) 20vw, (min-width: 640px) 28vw, 45vw"
                    className="object-cover"
                  />
                ) : (
                  <span aria-hidden className="absolute inset-0 flex items-center justify-center text-4xl">
                    🍨
                  </span>
                )}
                {badge && (
                  <span
                    className={cn(
                      "absolute left-2 top-2 rounded-pill px-2.5 py-1 text-sm font-bold",
                      badge.kind === "agotado" ? "bg-error-bg text-error" : "bg-warning-bg text-warning",
                    )}
                  >
                    {badge.label}
                  </span>
                )}
                {inCart > 0 && (
                  <span
                    aria-hidden
                    className="absolute right-2 top-2 inline-flex min-w-8 items-center justify-center rounded-pill bg-primary px-2 py-1 text-sm font-bold text-on-primary"
                  >
                    ×{inCart}
                  </span>
                )}
              </div>
              <div className="flex flex-1 flex-col justify-between gap-1 p-3">
                <span className="text-base font-semibold leading-tight text-ink">{p.name}</span>
                <span className="text-lg font-bold text-primary-text">{formatCents(p.priceCents)}</span>
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
