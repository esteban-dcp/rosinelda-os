"use client";

import Image from "next/image";
import { useId, type ReactNode } from "react";
import { EmptyArt } from "@/components/brand/empty-art";
import { ProductVisual } from "@/components/product-visual";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { formatCents } from "@/components/ui/format";
import { MinusIcon, PlusIcon, TrashIcon, UserIcon } from "@/components/ui/icons";
import type { ManualDiscountInput } from "@/lib/domain/discount";
import type { Totals } from "@/lib/domain/totals";
import type { CustomerView } from "./types";
import type { Cart } from "./cart";
import { DiscountControl } from "./discount-control";

function ivaLabel(ivaBps: number): string {
  return `${String(ivaBps / 100).replace(".", ",")} %`;
}

const stepBtn =
  "press inline-flex size-11 items-center justify-center rounded-full text-ink hover:bg-surface focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50";

export interface CartVisual {
  imageUrl: string | null;
  kind?: string;
}

export function CartPanel({
  cart,
  totals,
  promoNames,
  ivaBps,
  customer,
  visualOf,
  discount,
  discountError,
  discountCapLabel,
  validateDiscount,
  onApplyDiscount,
  onRemoveDiscount,
  loyaltySlot,
  onChangeCustomer,
  onDelta,
  onRemove,
  onClear,
  onPay,
}: {
  cart: Cart;
  totals: Totals | null;
  promoNames: ReadonlyMap<string, string>;
  ivaBps: number;
  customer: CustomerView | null;
  /** Foto o tipo de categoría de cada producto, para la miniatura de la línea. */
  visualOf: (productId: string) => CartVisual;
  /** Descuento manual aplicado al pedido (null = ninguno) y su error de validez, si lo hay. */
  discount: ManualDiscountInput | null;
  discountError: string | null;
  /** "máx. 10 %" para el cajero; null para el administrador (sin tope). */
  discountCapLabel: string | null;
  validateDiscount: (d: ManualDiscountInput) => string | null;
  onApplyDiscount: (d: ManualDiscountInput) => void;
  onRemoveDiscount: () => void;
  /** Tarjeta de fidelidad (progreso y canje) bajo el cliente. */
  loyaltySlot?: ReactNode;
  onChangeCustomer: () => void;
  onDelta: (productId: string, delta: number) => void;
  onRemove: (productId: string) => void;
  onClear: () => void;
  onPay: () => void;
}) {
  const lineById = new Map(totals?.lines.map((l) => [l.productId, l]));
  const hintId = useId();
  // Por qué no se puede cobrar todavía (el botón deshabilitado sigue legible y lo explica).
  const payHint = cart.length === 0 || !totals ? "Agrega un producto para cobrar." : discountError !== null ? "Corrige el descuento para cobrar." : null;
  return (
    <div className="flex flex-col gap-4">
      <button
        type="button"
        onClick={onChangeCustomer}
        className="press group flex min-h-14 items-center gap-3 rounded-[1.1rem] bg-surface-2 p-3 text-left hover:bg-brand-1-soft focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-surface text-primary-text">
          <UserIcon />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-bold uppercase tracking-[0.12em] text-muted">Cliente</span>
          <span className="block truncate font-semibold">{customer ? customer.name : "Consumidor final"}</span>
          {customer && <span className="block text-sm text-muted">{customer.docNumber}</span>}
        </span>
        <span className="rounded-pill bg-surface px-3 py-1.5 text-sm font-semibold text-primary-text group-hover:bg-primary group-hover:text-on-primary">
          Cambiar
        </span>
      </button>

      {loyaltySlot}

      {cart.length === 0 ? (
        <div className="vp-rise flex flex-col items-center gap-2 rounded-[1.25rem] border-2 border-dashed border-line px-4 py-8 text-center">
          <EmptyArt className="w-28" />
          <p className="font-display text-lg font-semibold">La paila está vacía</p>
          <p className="max-w-56 text-sm text-muted">Toque un producto para agregarlo al pedido.</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {cart.map((i) => {
            const l = lineById.get(i.productId);
            const promo = promoNames.get(i.productId);
            const atMax = i.qty >= (i.maxQty ?? Infinity);
            const v = visualOf(i.productId);
            return (
              <li key={i.productId} className="vp-rise flex flex-col gap-2 rounded-[1.1rem] border border-line bg-surface p-2.5">
                <div className="flex items-start gap-3">
                  <span className="relative size-12 shrink-0 overflow-hidden rounded-[0.8rem] bg-surface-2">
                    {v.imageUrl ? (
                      <Image src={v.imageUrl} alt="" fill sizes="48px" className="object-cover" />
                    ) : (
                      <ProductVisual name={i.name} categoryKind={v.kind} className="size-full" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold leading-tight">{i.name}</p>
                    <p className="text-sm text-muted" data-num>
                      {formatCents(i.unitPriceCents)} c/u
                    </p>
                  </div>
                  <p className="font-display text-lg font-bold">
                    <AnimatedNumber value={l ? l.lineTotalCents : i.unitPriceCents * i.qty} format={formatCents} />
                  </p>
                </div>
                {promo && l && (
                  <p className="vp-rise w-fit rounded-pill bg-success-bg px-2.5 py-0.5 text-sm font-semibold text-success">
                    {promo}: −{formatCents(l.promoDiscountCents)}
                  </p>
                )}
                {l && l.loyaltyDiscountCents > 0 && (
                  <p className="vp-rise w-fit rounded-pill bg-accent px-2.5 py-0.5 text-sm font-semibold text-on-accent" data-num>
                    Premio de fidelidad: −{formatCents(l.loyaltyDiscountCents)}
                  </p>
                )}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center rounded-pill bg-surface-2 p-0.5" role="group" aria-label={`Cantidad de ${i.name}`}>
                    <button type="button" className={stepBtn} onClick={() => onDelta(i.productId, -1)} aria-label={`Quitar una unidad de ${i.name}`}>
                      <MinusIcon />
                    </button>
                    <span key={i.qty} className="vp-pop min-w-9 text-center font-display text-xl font-bold" aria-live="polite" data-num>
                      {i.qty}
                    </span>
                    <button
                      type="button"
                      className={stepBtn}
                      onClick={() => onDelta(i.productId, 1)}
                      disabled={atMax}
                      aria-label={`Agregar una unidad de ${i.name}`}
                    >
                      <PlusIcon />
                    </button>
                  </div>
                  {atMax && i.maxQty !== null && i.maxQty < 99 && (
                    <span className="text-sm font-semibold text-warning">Máximo disponible</span>
                  )}
                  <button
                    type="button"
                    onClick={() => onRemove(i.productId)}
                    aria-label={`Quitar ${i.name} del pedido`}
                    className="press inline-flex size-11 items-center justify-center rounded-full text-muted hover:bg-error-bg hover:text-error focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  >
                    <TrashIcon />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <DiscountControl
        applied={discount}
        capLabel={discountCapLabel}
        error={discountError}
        disabled={cart.length === 0}
        validate={validateDiscount}
        onApply={onApplyDiscount}
        onRemove={onRemoveDiscount}
      />

      <dl className="flex flex-col gap-1.5 rounded-[1.25rem] bg-surface-2 p-4" aria-live="polite" aria-atomic="true">
        <Row label="Subtotal" value={totals?.subtotalCents ?? 0} />
        <Row label="Promociones" value={totals?.promoDiscountCents ?? 0} minus tone={totals && totals.promoDiscountCents > 0 ? "success" : undefined} />
        {(totals?.loyaltyDiscountCents ?? 0) > 0 && (
          <Row label="Premio de fidelidad" value={totals?.loyaltyDiscountCents ?? 0} minus tone="success" />
        )}
        <Row label="Descuento manual" value={totals?.manualDiscountCents ?? 0} minus tone={totals && totals.manualDiscountCents > 0 ? "success" : undefined} />
        <Row label={`IVA (${ivaLabel(ivaBps)})`} value={totals?.taxCents ?? 0} />
        <div className="mt-1.5 flex items-baseline justify-between border-t-2 border-dashed border-line-strong/50 pt-2.5">
          <dt className="text-lg font-bold">Total</dt>
          <dd className="font-display text-4xl font-bold tracking-tight text-primary-text">
            <AnimatedNumber value={totals?.totalCents ?? 0} format={formatCents} />
          </dd>
        </div>
      </dl>
      <p className="-mt-2 text-xs text-muted">Vista previa: el total final lo confirma el servidor al cobrar.</p>

      {/* Pegado al borde inferior de la hoja/columna: "Cobrar" siempre a mano aunque el pedido sea largo.
          -bottom-4 + pb-4 cubre el relleno inferior del contenedor (nada asoma por debajo). */}
      <div className="sticky -bottom-4 z-10 -mx-2 flex flex-col gap-2 bg-surface px-2 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-2 shadow-[0_-14px_16px_-14px_color-mix(in_srgb,var(--rosi-cafe)_40%,transparent)]">
        <Button
          size="lg"
          disabled={payHint !== null}
          aria-describedby={payHint ? hintId : undefined}
          onClick={onPay}
          className="vp-sheen min-h-16 text-xl"
        >
          {payHint ? "Cobrar" : `Cobrar ${formatCents(totals!.totalCents)}`}
        </Button>
        {payHint && (
          <p id={hintId} className="-mt-1 text-center text-sm font-semibold text-muted">
            {payHint}
          </p>
        )}
      </div>
      <Button variant="ghost" className="-mt-4" disabled={cart.length === 0} onClick={onClear}>
        Vaciar pedido
      </Button>
    </div>
  );
}

function Row({ label, value, tone, minus }: { label: string; value: number; tone?: "success"; minus?: boolean }) {
  return (
    <div className="flex items-baseline justify-between">
      <dt className="text-muted">{label}</dt>
      <dd className={cn("font-semibold", tone === "success" && "text-success")}>
        <AnimatedNumber value={value} format={(n) => (minus && n > 0 ? `−${formatCents(n)}` : formatCents(n))} />
      </dd>
    </div>
  );
}
