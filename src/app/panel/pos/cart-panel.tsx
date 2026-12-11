"use client";

import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { formatCents } from "@/components/ui/format";
import type { Totals } from "@/lib/domain/totals";
import type { CustomerView } from "./types";
import type { Cart } from "./cart";

function ivaLabel(ivaBps: number): string {
  return `${String(ivaBps / 100).replace(".", ",")} %`;
}

const stepBtn =
  "inline-flex size-11 items-center justify-center rounded-md border border-line-strong bg-surface text-xl font-bold text-ink transition active:scale-95 hover:bg-surface-2 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-40";

export function CartPanel({
  cart,
  totals,
  promoNames,
  ivaBps,
  customer,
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
  onChangeCustomer: () => void;
  onDelta: (productId: string, delta: number) => void;
  onRemove: (productId: string) => void;
  onClear: () => void;
  onPay: () => void;
}) {
  const lineById = new Map(totals?.lines.map((l) => [l.productId, l]));
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2 rounded-md bg-surface-2 p-3">
        <div className="min-w-0">
          <p className="text-sm text-muted">Cliente</p>
          <p className="truncate font-semibold">{customer ? customer.name : "Consumidor final"}</p>
          {customer && <p className="text-sm text-muted">{customer.docNumber}</p>}
        </div>
        <Button variant="secondary" onClick={onChangeCustomer}>
          Cambiar
        </Button>
      </div>

      {cart.length === 0 ? (
        <p className="rounded-md border border-dashed border-line-strong p-6 text-center text-muted">
          El pedido está vacío. Toque un producto para agregarlo.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {cart.map((i) => {
            const l = lineById.get(i.productId);
            const promo = promoNames.get(i.productId);
            const atMax = i.qty >= (i.maxQty ?? Infinity);
            return (
              <li key={i.productId} className="flex flex-col gap-2 rounded-md border border-line p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold leading-tight">{i.name}</p>
                    <p className="text-sm text-muted">{formatCents(i.unitPriceCents)} c/u</p>
                  </div>
                  <p className="font-bold">{formatCents(l ? l.lineTotalCents : i.unitPriceCents * i.qty)}</p>
                </div>
                {promo && l && (
                  <p className="text-sm font-semibold text-success">
                    {promo}: −{formatCents(l.discountCents)}
                  </p>
                )}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2" role="group" aria-label={`Cantidad de ${i.name}`}>
                    <button type="button" className={stepBtn} onClick={() => onDelta(i.productId, -1)} aria-label={`Quitar una unidad de ${i.name}`}>
                      <span aria-hidden>−</span>
                    </button>
                    <span className="min-w-8 text-center text-lg font-bold" aria-live="polite">
                      {i.qty}
                    </span>
                    <button
                      type="button"
                      className={stepBtn}
                      onClick={() => onDelta(i.productId, 1)}
                      disabled={atMax}
                      aria-label={`Agregar una unidad de ${i.name}`}
                    >
                      <span aria-hidden>+</span>
                    </button>
                  </div>
                  {atMax && i.maxQty !== null && i.maxQty < 99 && (
                    <span className="text-sm font-semibold text-warning">Máximo disponible</span>
                  )}
                  <Button variant="ghost" onClick={() => onRemove(i.productId)} aria-label={`Quitar ${i.name} del pedido`}>
                    Quitar
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <dl className="flex flex-col gap-1.5 border-t border-line pt-3" aria-live="polite" aria-atomic="true">
        <Row label="Subtotal" value={totals ? formatCents(totals.subtotalCents) : "$0,00"} />
        <Row label="Descuento" value={totals ? `−${formatCents(totals.discountCents)}` : "$0,00"} tone={totals && totals.discountCents > 0 ? "success" : undefined} />
        <Row label={`IVA (${ivaLabel(ivaBps)})`} value={totals ? formatCents(totals.taxCents) : "$0,00"} />
        <div className="mt-1 flex items-baseline justify-between border-t border-line-strong pt-2">
          <dt className="text-lg font-bold">Total</dt>
          <dd className="font-display text-3xl font-bold text-primary-text">{totals ? formatCents(totals.totalCents) : "$0,00"}</dd>
        </div>
      </dl>
      <p className="text-xs text-muted">Vista previa: el total final lo confirma el servidor al cobrar.</p>

      <div className="flex flex-col gap-2">
        <Button size="lg" disabled={cart.length === 0 || !totals} onClick={onPay}>
          Cobrar {totals ? formatCents(totals.totalCents) : ""}
        </Button>
        <Button variant="ghost" disabled={cart.length === 0} onClick={onClear}>
          Vaciar pedido
        </Button>
      </div>
    </div>
  );
}

function Row({ label, value, tone }: { label: string; value: string; tone?: "success" }) {
  return (
    <div className="flex items-baseline justify-between">
      <dt className="text-muted">{label}</dt>
      <dd className={cn("font-semibold", tone === "success" && "text-success")}>{value}</dd>
    </div>
  );
}
