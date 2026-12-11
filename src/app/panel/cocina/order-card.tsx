"use client";

import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { CheckIcon, ClockIcon } from "@/components/ui/icons";
import type { KitchenOrder } from "@/lib/services/kitchen";
import { ADVANCE, formatClock, formatMinutes, URGENCY_LABEL, urgencyOf, type Urgency } from "./kitchen-format";

const EDGE: Record<Urgency, string> = {
  ok: "border-l-brand-2",
  warn: "border-l-brand-3",
  late: "border-l-primary",
};
const PILL: Record<Urgency, string> = {
  ok: "bg-brand-2-soft text-ink",
  warn: "bg-accent text-on-accent",
  late: "bg-error-bg text-error",
};

type Props = {
  order: KitchenOrder;
  canUpdate: boolean;
  busy: boolean;
  onAdvance: (order: KitchenOrder) => void;
};

/** Tarjeta táctil de un pedido: número corto, cliente, ítems, tiempo con urgencia y un botón grande. */
export function OrderCard({ order, canUpdate, busy, onAdvance }: Props) {
  const step = ADVANCE[order.status];
  const done = order.status === "entregada";
  const urgency = urgencyOf(order.minutes);
  return (
    <li
      data-sale-id={order.saleId}
      data-status={order.status}
      className={cn(
        "vp-rise flex flex-col gap-3 rounded-[1.25rem] border border-line border-l-8 bg-surface p-4 shadow-1",
        done ? "border-l-line-strong" : EDGE[urgency],
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <p className="font-display text-2xl font-extrabold leading-none tracking-tight text-ink">
          <span className="sr-only">Pedido </span>
          {order.shortLabel}
        </p>
        {done ? (
          <span className="inline-flex items-center gap-1.5 rounded-pill bg-success-bg px-3 py-1.5 text-base font-semibold text-success">
            <CheckIcon width={18} height={18} />
            Entregado {formatClock(order.updatedAt ?? order.createdAt)}
          </span>
        ) : (
          <span
            className={cn("inline-flex items-center gap-1.5 rounded-pill px-3 py-1.5 text-base font-bold tabular-nums", PILL[urgency])}
            title={`Cobrado a las ${formatClock(order.createdAt)}`}
          >
            <ClockIcon width={18} height={18} />
            {formatMinutes(order.minutes)}
            <span className="font-semibold">· {URGENCY_LABEL[urgency]}</span>
          </span>
        )}
      </div>
      <p className="-mt-1 truncate text-lg text-ink" title={order.customerName}>
        {order.customerName}
      </p>

      <ul className="flex flex-col gap-1.5 text-lg leading-snug">
        {order.items.map((i) => (
          <li key={i.name} className="flex items-baseline gap-2">
            <span className="min-w-9 shrink-0 text-right font-bold tabular-nums text-primary-text">{i.qty}×</span>
            <span className="min-w-0 break-words text-ink">{i.name}</span>
          </li>
        ))}
      </ul>

      <p className="text-sm text-muted">Cobrado a las {formatClock(order.createdAt)}</p>

      {step && canUpdate && (
        <Button size="lg" loading={busy} onClick={() => onAdvance(order)} className="w-full text-lg">
          {step.label}
          <span className="sr-only"> del pedido {order.shortLabel}</span>
        </Button>
      )}
    </li>
  );
}
