"use client";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { formatCents } from "@/components/ui/format";
import { CloseIcon, ConeIcon } from "@/components/ui/icons";
import type { LoyaltyOption } from "./cart";
import type { CustomerView, LoyaltyView } from "./types";
import "./loyalty.css";

export type LoyaltyCardState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ok"; status: LoyaltyView };

/** Premio ya aplicado al pedido (para el chip con opción de quitarlo). */
export type AppliedReward = { name: string; cents: number };

/**
 * Tarjeta de fidelidad del cliente elegido: progreso "7 de 10 compras", premio disponible y chip del canje.
 * Sin cliente (o con el Consumidor final) invita a identificarlo; con el programa desactivado no se muestra.
 */
export function LoyaltyCard({
  customer,
  state,
  every,
  applied,
  canRedeem,
  onRedeem,
  onRemove,
  onIdentify,
}: {
  customer: CustomerView | null;
  state: LoyaltyCardState;
  /** Compras por premio de la configuración (para el texto sin cliente). */
  every: number;
  applied: AppliedReward | null;
  /** El pedido tiene al menos una línea elegible (cono, copa o sabor). */
  canRedeem: boolean;
  onRedeem: () => void;
  onRemove: () => void;
  onIdentify: () => void;
}) {
  const identified = customer !== null && !(state.kind === "ok" && !state.status.accrues);
  if (!identified) {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-[1.1rem] border-2 border-dashed border-line p-3">
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-3-soft text-ink">
          <ConeIcon />
        </span>
        <p className="min-w-[13rem] flex-1 text-sm">
          <span className="block font-semibold">Identifica al cliente para acumular puntos</span>
          <span className="block text-muted">Cada {every} compras, un helado gratis. El Consumidor final no acumula.</span>
        </p>
        <Button variant="secondary" className="ml-auto shrink-0" onClick={onIdentify}>
          Identificar
        </Button>
      </div>
    );
  }
  if (state.kind === "loading") {
    return (
      <div role="status" className="flex min-h-14 items-center gap-3 rounded-[1.1rem] border border-line bg-surface p-3 text-muted">
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-3-soft text-ink">
          <ConeIcon />
        </span>
        Consultando los puntos del cliente…
      </div>
    );
  }
  if (state.kind === "error") {
    return (
      <p role="alert" className="rounded-[1.1rem] bg-warning-bg p-3 text-sm font-semibold text-warning">
        {state.message}
      </p>
    );
  }

  const s = state.status;
  const ready = s.available > 0;
  // Con un premio listo la barra va llena; si no, la posición dentro del ciclo actual.
  const shown = ready ? s.every : s.cycle;
  const missing = s.toNext;
  return (
    <section aria-label="Programa de puntos" className="vp-rise flex flex-col gap-2.5 rounded-[1.1rem] border border-line bg-surface p-3">
      <div className="flex items-center gap-3">
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-3-soft text-ink">
          <ConeIcon />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-muted">Programa de puntos</p>
          <p className="font-semibold leading-tight" data-num>
            {shown} de {s.every} compras
            <span className="font-normal text-muted">
              {ready ? "" : ` · ${missing === 1 ? "falta 1" : `faltan ${missing}`} para tu helado gratis`}
            </span>
          </p>
        </div>
      </div>
      <div
        role="progressbar"
        aria-label="Compras para el helado gratis"
        aria-valuemin={0}
        aria-valuemax={s.every}
        aria-valuenow={shown}
        aria-valuetext={`${shown} de ${s.every} compras`}
        className="h-3 overflow-hidden rounded-pill bg-surface-2"
      >
        <div key={shown} className={`loy-fill h-full rounded-pill ${ready ? "bg-success" : "bg-primary"}`} style={{ transform: `scaleX(${shown / s.every})` }} />
      </div>

      {applied ? (
        <div className="vp-rise flex items-center gap-2 rounded-[1.1rem] bg-accent p-2 pl-3 text-on-accent">
          <ConeIcon aria-hidden className="shrink-0" />
          <p className="min-w-0 flex-1 font-semibold leading-tight" data-num>
            Premio de fidelidad −{formatCents(applied.cents)}
            <span className="block truncate text-sm font-normal">1 {applied.name} gratis</span>
          </p>
          <button
            type="button"
            onClick={onRemove}
            aria-label="Quitar premio de fidelidad"
            className="press inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-plate/60 focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus"
          >
            <CloseIcon aria-hidden />
          </button>
        </div>
      ) : ready ? (
        <>
          <p className="vp-pop rounded-md bg-success-bg px-3 py-2 font-semibold text-success">
            {s.available === 1 ? "¡Tiene un helado gratis para canjear!" : `¡Tiene ${s.available} helados gratis para canjear!`}
          </p>
          <Button size="lg" className="min-h-12" disabled={!canRedeem} onClick={onRedeem} icon={<ConeIcon aria-hidden />}>
            Canjear helado gratis
          </Button>
          {!canRedeem && <p className="text-sm text-muted">Agregue un cono, una copa o un sabor al pedido para canjearlo.</p>}
        </>
      ) : null}
    </section>
  );
}

/** Selector de la línea del pedido que se lleva el helado gratis (una unidad, hasta el tope). */
export function LoyaltyRedeemDialog({
  open,
  onClose,
  options,
  capCents,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  options: readonly LoyaltyOption[];
  capCents: number;
  onSelect: (productId: string) => void;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Canjear helado gratis"
      description={`Elija la línea del pedido: se regala una unidad, hasta ${formatCents(capCents)}.`}
    >
      {options.length === 0 ? (
        <p className="rounded-md bg-surface-2 p-3 text-muted">Agregue un cono, una copa o un sabor al pedido para canjear el premio.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {options.map((o) => (
            <li key={o.productId}>
              <button
                type="button"
                disabled={o.rewardCents < 1}
                onClick={() => onSelect(o.productId)}
                className="press flex min-h-14 w-full items-center gap-3 rounded-[1.1rem] border border-line bg-surface p-3 text-left hover:border-primary-brand hover:bg-brand-1-soft focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{o.name}</span>
                  <span className="block text-sm text-muted" data-num>
                    {o.qty > 1 ? `${o.qty} en el pedido · se regala 1 · ` : ""}
                    {o.rewardCents < 1 ? "ya es gratis" : o.rewardCents < o.unitNetCents ? `unidad ${formatCents(o.unitNetCents)} · tope ${formatCents(capCents)}` : `unidad ${formatCents(o.unitNetCents)}`}
                  </span>
                </span>
                <span className="rounded-pill bg-success-bg px-3 py-1.5 font-display text-lg font-bold text-success" data-num>
                  −{formatCents(o.rewardCents)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Button variant="ghost" onClick={onClose}>
        Cancelar
      </Button>
    </Dialog>
  );
}
