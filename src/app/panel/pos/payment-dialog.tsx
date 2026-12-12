"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/feedback";
import { Field } from "@/components/ui/field";
import { formatCents } from "@/components/ui/format";
import { cn } from "@/components/ui/cn";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { burst } from "@/components/ui/celebrate";
import { CardIcon, CashIcon, CheckIcon, TransferIcon } from "@/components/ui/icons";
import type { ManualDiscountInput } from "@/lib/domain/discount";
import type { Totals } from "@/lib/domain/totals";
import { checkout } from "./actions";
import { centsToInput, changeFor, parseCash, QUICK_BILLS_CENTS, REFERENCE_RE, toCheckoutLines, type Cart } from "./cart";
import type { CheckoutResult, CustomerView, PaymentMethod } from "./types";

type Phase =
  | { name: "form" }
  | { name: "busy" }
  | { name: "done"; result: CheckoutResult }
  | { name: "neterr" };

const METHODS: { id: PaymentMethod; label: string; Icon: typeof CashIcon }[] = [
  { id: "efectivo", label: "Efectivo", Icon: CashIcon },
  { id: "tarjeta", label: "Tarjeta", Icon: CardIcon },
  { id: "transferencia", label: "Transferencia", Icon: TransferIcon },
];

type Props = {
  open: boolean;
  /** Cierra el diálogo (si la venta ya se cerró, el padre también inicia el pedido nuevo). */
  onClose: () => void;
  cart: Cart;
  totals: Totals | null;
  /** Descuento manual aplicado: se manda al servidor, que lo recalcula y valida (tope del cajero). */
  discount: ManualDiscountInput | null;
  /** Producto de la línea que se lleva el helado gratis (premio de fidelidad); null = sin canje. El servidor lo valida. */
  loyaltyProductId: string | null;
  customer: CustomerView | null;
  /** Misma clave en todos los reintentos del mismo carrito: el servidor no duplica la venta. */
  idempotencyKey: string;
  rejectLast4: string[];
  onSold: () => void;
  onStale: () => void;
  /** El servidor rechazó el premio (no disponible, cliente, línea...): el POS lo quita y vuelve a consultar. */
  onPrizeRejected: () => void;
};

export function PaymentDialog({ open, onClose, ...rest }: Props) {
  const [closable, setClosable] = useState(true);
  return (
    <Dialog open={open} onClose={closable ? onClose : undefined} title="Cobrar pedido" sheet className="max-w-xl max-sm:mb-0 max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none max-h-[94dvh] overflow-y-auto">
      {open && <Body {...rest} onClose={onClose} onClosable={setClosable} />}
    </Dialog>
  );
}

function Body({
  cart,
  totals,
  discount,
  loyaltyProductId,
  customer,
  idempotencyKey,
  rejectLast4,
  onSold,
  onStale,
  onPrizeRejected,
  onClose,
  onClosable,
}: Omit<Props, "open"> & { onClosable: (v: boolean) => void }) {
  const [phase, setPhase] = useState<Phase>({ name: "form" });
  const [method, setMethod] = useState<PaymentMethod>("efectivo");
  const [cashText, setCashText] = useState("");
  const [last4, setLast4] = useState("");
  const [reference, setReference] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const lock = useRef(false);
  const focusRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    onClosable(phase.name !== "busy");
  }, [phase.name, onClosable]);
  useEffect(() => {
    if (phase.name === "done" || phase.name === "neterr") focusRef.current?.focus();
  }, [phase]);

  const total = totals?.totalCents ?? 0;
  const received = parseCash(cashText);
  const change = changeFor(total, received);
  const refOk = REFERENCE_RE.test(reference.trim());
  const valid =
    totals !== null &&
    (method === "efectivo" ? change !== null : method === "tarjeta" ? /^\d{4}$/.test(last4) : refOk);

  async function submit() {
    if (lock.current || !valid) return;
    lock.current = true;
    setPhase({ name: "busy" });
    try {
      const payment =
        method === "efectivo"
          ? ({ method, receivedCents: received ?? 0 } as const)
          : method === "tarjeta"
            ? ({ method, last4 } as const)
            : ({ method, reference: reference.trim(), confirmed } as const);
      const result = await checkout({
        lines: toCheckoutLines(cart),
        customerId: customer?.id,
        payment,
        ...(discount ? { manualDiscount: discount } : {}),
        ...(loyaltyProductId ? { loyaltyRedemption: { productId: loyaltyProductId } } : {}),
        idempotencyKey,
      });
      if (result.ok) onSold();
      else if (result.kind === "sin_stock") onStale();
      else if (result.kind === "validacion" && result.code.startsWith("PREMIO_")) onPrizeRejected();
      setPhase({ name: "done", result });
    } catch {
      setPhase({ name: "neterr" });
    } finally {
      lock.current = false;
    }
  }

  if (phase.name === "done") {
    return (
      <div ref={focusRef} tabIndex={-1} className="flex flex-col gap-4 outline-none">
        <Result
          result={phase.result}
          onRetry={() => setPhase({ name: "form" })}
          onResubmit={() => void submit()}
          onClose={onClose}
        />
      </div>
    );
  }

  if (phase.name === "neterr") {
    return (
      <div ref={focusRef} tabIndex={-1} className="flex flex-col gap-3 outline-none">
        <RetryPanel
          title="Se cortó la conexión"
          description="No sabemos si el cobro llegó al servidor. Reintentar es seguro: usa la misma clave de cobro, así que la venta no se duplica y, si ya se había registrado, verá la misma factura."
          onResubmit={() => void submit()}
          onBack={() => setPhase({ name: "form" })}
        />
      </div>
    );
  }

  const busy = phase.name === "busy";
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="rounded-[1.25rem] bg-brand-1-soft px-4 py-3" aria-live="polite">
        {totals && (totals.manualDiscountCents > 0 || totals.loyaltyDiscountCents > 0) && (
          <dl className="mb-2 flex flex-col gap-0.5 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Subtotal</dt>
              <dd data-num>{formatCents(totals.subtotalCents)}</dd>
            </div>
            {totals.promoDiscountCents > 0 && (
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Promociones</dt>
                <dd className="text-success" data-num>−{formatCents(totals.promoDiscountCents)}</dd>
              </div>
            )}
            {totals.loyaltyDiscountCents > 0 && (
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Premio de fidelidad (helado gratis)</dt>
                <dd className="text-success" data-num>−{formatCents(totals.loyaltyDiscountCents)}</dd>
              </div>
            )}
            {totals.manualDiscountCents > 0 && (
              <div className="flex justify-between gap-3">
                <dt className="min-w-0 truncate text-muted">Descuento manual ({totals.manualDiscountReason})</dt>
                <dd className="shrink-0 text-success" data-num>−{formatCents(totals.manualDiscountCents)}</dd>
              </div>
            )}
          </dl>
        )}
        <p className="flex items-baseline justify-between">
          <span className="font-semibold">Total a cobrar</span>
          <span className="font-display text-4xl font-bold tracking-tight text-primary-text" data-num>
            {formatCents(total)}
          </span>
        </p>
      </div>

      <fieldset className="flex flex-col gap-2" disabled={busy}>
        <legend className="mb-1 text-sm font-semibold">Método de pago</legend>
        {/* En celulares angostos "Transferencia" recibe más ancho para no salirse de su tarjeta. */}
        <div className="grid grid-cols-[1fr_1fr_1.3fr] gap-1.5 sm:grid-cols-3 sm:gap-2">
          {METHODS.map((m) => (
            <label
              key={m.id}
              className={cn(
                "press group relative flex min-h-22 min-w-0 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[1.1rem] border-2 border-line bg-surface px-1 py-2 text-center text-[0.95rem] font-semibold sm:p-2 sm:text-base hover:border-line-strong has-checked:border-primary has-checked:bg-primary has-checked:text-on-primary has-checked:shadow-2 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus",
              )}
            >
              <input
                type="radio"
                name="method"
                value={m.id}
                checked={method === m.id}
                onChange={() => setMethod(m.id)}
                className="sr-only"
              />
              <m.Icon width={28} height={28} className="transition-transform duration-[var(--dur-3)] ease-[var(--e-bouncy)] group-has-checked:scale-110 group-has-checked:-rotate-6 motion-reduce:transition-none" />
              {m.label}
              {method === m.id && (
                <span aria-hidden className="vp-pop absolute right-1.5 top-1.5 inline-flex size-6 items-center justify-center rounded-full bg-on-primary text-primary-text">
                  <CheckIcon width={16} height={16} strokeWidth={2.6} />
                </span>
              )}
            </label>
          ))}
        </div>
      </fieldset>

      {method === "efectivo" && (
        <div className="flex flex-col gap-3">
          <Field
            label="Efectivo recibido"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            value={cashText}
            onChange={(e) => setCashText(e.target.value)}
            disabled={busy}
            error={cashText !== "" && received === null ? "Escriba un monto válido, por ejemplo 20 o 20.50." : undefined}
          />
          <div className="flex flex-wrap gap-2" role="group" aria-label="Billetes rápidos">
            {QUICK_BILLS_CENTS.map((c) => (
              <Button key={c} variant="secondary" disabled={busy} onClick={() => setCashText(centsToInput(c))} className="min-w-16 rounded-pill font-display text-lg">
                ${c / 100}
              </Button>
            ))}
            <Button variant="secondary" disabled={busy} onClick={() => setCashText(centsToInput(total))} className="rounded-pill">
              Exacto
            </Button>
          </div>
          <p aria-live="polite" className="min-h-12 text-lg font-bold">
            {received === null ? (
              <span className="text-muted">Ingrese el efectivo recibido.</span>
            ) : change !== null ? (
              <span className="vp-rise inline-flex items-baseline gap-2 rounded-pill bg-success-bg px-4 py-2 text-success">
                Vuelto:{" "}
                <span className="font-display text-2xl">
                  <AnimatedNumber value={change} format={formatCents} />
                </span>
              </span>
            ) : (
              <span className="text-error">Faltan {formatCents(total - received)}</span>
            )}
          </p>
        </div>
      )}

      {method === "tarjeta" && (
        <div className="flex flex-col gap-3">
          <p role="note" className="rounded-md bg-warning-bg p-3 font-semibold text-warning">
            No ingrese el número completo de la tarjeta: solo los últimos 4 dígitos.
          </p>
          <Field
            label="Últimos 4 dígitos"
            name="last4"
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            placeholder="1234"
            value={last4}
            onChange={(e) => setLast4(e.target.value.replace(/\D/g, "").slice(0, 4))}
            disabled={busy}
            hint={
              rejectLast4.length > 0
                ? `Demostración: las tarjetas terminadas en ${rejectLast4.join(", ")} se rechazan.`
                : undefined
            }
          />
        </div>
      )}

      {method === "transferencia" && (
        <div className="flex flex-col gap-3">
          <Field
            label="Número de referencia"
            autoComplete="off"
            maxLength={40}
            value={reference}
            onChange={(e) => setReference(e.target.value.replace(/[^A-Za-z0-9-]/g, ""))}
            disabled={busy}
            hint="4 a 40 caracteres: letras, números o guiones."
          />
          <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-line-strong p-3 font-semibold has-focus-visible:outline-3 has-focus-visible:outline-focus">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              disabled={busy}
              className="size-6 accent-primary"
            />
            Confirmar recepción de la transferencia
          </label>
          {!confirmed && (
            <p className="text-sm text-muted">
              Sin confirmar se guarda un intento pendiente y la venta no se cierra.
            </p>
          )}
        </div>
      )}

      <Button type="submit" size="lg" loading={busy} disabled={!valid} className="vp-sheen min-h-16 whitespace-normal text-balance text-xl leading-tight max-sm:text-lg">
        {method === "transferencia" && !confirmed ? "Registrar transferencia pendiente" : `Cobrar ${formatCents(total)}`}
      </Button>
      <Button variant="ghost" onClick={onClose} disabled={busy}>
        Cancelar
      </Button>
    </form>
  );
}

/** Fallo de red o del servidor: el pedido se conserva y "Reintentar" reenvía el MISMO cobro (misma clave). */
function RetryPanel({ title, description, onResubmit, onBack }: { title: string; description: string; onResubmit: () => void; onBack: () => void }) {
  return (
    <>
      <div role="alert" className="vp-shake flex flex-col gap-1 rounded-[1.25rem] bg-error-bg p-4 text-error">
        <p className="font-display text-2xl font-bold">{title}</p>
        <p>{description}</p>
      </div>
      <p className="rounded-[1.1rem] bg-surface-2 p-3 text-sm">
        <strong>El pedido se conserva</strong> con sus productos, cliente y descuentos.
      </p>
      <Button size="lg" onClick={onResubmit} className="min-h-16 text-xl">
        Reintentar el cobro
      </Button>
      <Button variant="ghost" onClick={onBack}>
        Volver al cobro
      </Button>
    </>
  );
}

function Result({
  result,
  onRetry,
  onResubmit,
  onClose,
}: {
  result: CheckoutResult;
  onRetry: () => void;
  /** Reenvía el mismo cobro con la misma clave de idempotencia. */
  onResubmit: () => void;
  onClose: () => void;
}) {
  if (result.ok) {
    return (
      <>
        <Celebration>
          <div role="status" className="flex flex-col items-center gap-1 text-center">
            <span aria-hidden className="vp-pop mb-2 inline-flex size-16 items-center justify-center rounded-full bg-success text-success-bg shadow-2">
              <CheckIcon width={34} height={34} strokeWidth={2.6} />
            </span>
            <p className="font-display text-2xl font-semibold text-success">¡Venta registrada!</p>
            <p className="mt-2 text-xs font-bold uppercase tracking-[0.16em] text-muted">Factura</p>
            <p className="vp-rise font-display text-4xl font-bold tracking-tight text-ink sm:text-5xl" data-num>
              {result.invoiceLabel}
            </p>
            {result.replayed && (
              <p className="mt-1 text-sm text-muted">Venta ya registrada, factura {result.invoiceLabel}</p>
            )}
          </div>
        </Celebration>
        {result.loyalty && <LoyaltyMessage result={result} />}
        {result.manualDiscountCents > 0 && (
          <p className="rounded-[1.1rem] bg-success-bg p-3 text-success" data-num>
            Descuento manual aplicado: −{formatCents(result.manualDiscountCents)}
            {result.manualDiscountReason ? ` (${result.manualDiscountReason})` : ""}
          </p>
        )}
        <dl className={cn("grid gap-2", result.method === "efectivo" && "grid-cols-2")}>
          <div className="flex items-baseline justify-between gap-3 rounded-[1.1rem] bg-surface-2 p-3 has-[+div]:block">
            <dt className="text-sm text-muted">Total cobrado</dt>
            <dd className="font-display text-2xl font-bold" data-num>{formatCents(result.totalCents)}</dd>
          </div>
          {result.method === "efectivo" && (
            <div className="rounded-[1.1rem] bg-success-bg p-3 text-success">
              <dt className="text-sm">Vuelto</dt>
              <dd className="font-display text-2xl font-bold" data-num>{formatCents(result.changeCents)}</dd>
            </div>
          )}
        </dl>
        <Link
          href={`/panel/facturas/${result.invoiceId}`}
          className="press inline-flex min-h-14 items-center justify-center rounded-[0.95rem] border border-line-strong bg-surface px-6 text-lg font-semibold text-ink hover:border-ink hover:bg-surface-2 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          Ver / imprimir factura
        </Link>
        <Button size="lg" onClick={onClose}>
          Nueva venta
        </Button>
      </>
    );
  }
  switch (result.kind) {
    case "rechazado":
    case "pendiente":
      return (
        <>
          <div
            role="alert"
            className={cn(
              "flex flex-col gap-1 rounded-[1.25rem] p-4",
              result.kind === "rechazado" ? "vp-shake bg-error-bg text-error" : "vp-rise bg-warning-bg text-warning",
            )}
          >
            <p className="font-display text-2xl font-bold">
              {result.kind === "rechazado" ? "Pago rechazado" : "Pago pendiente"}
            </p>
            <p className="text-lg">{result.reason}</p>
          </div>
          <p className="text-muted">
            {result.kind === "rechazado" ? "No se cerró la venta." : "La venta sigue abierta."} El intento quedó guardado y el pedido se
            conserva: pruebe con otro método.
          </p>
          <Button size="lg" onClick={onRetry}>
            Probar otro método
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Volver al pedido
          </Button>
        </>
      );
    case "sin_stock":
      return (
        <>
          <div role="alert" className="rounded-md bg-error-bg p-4 text-error">
            <p className="font-display text-2xl font-bold">Sin stock suficiente</p>
            <p>{result.message}</p>
          </div>
          <ul className="flex flex-col gap-2">
            {result.shortages.map((s) => (
              <li key={s.supplyName} className="rounded-md border border-line p-3">
                <p className="font-semibold">{s.supplyName}</p>
                <p className="text-sm text-muted">
                  Necesita {s.needed} {s.unit}, hay {s.available} {s.unit}. Afecta a: {s.products.join(", ")}.
                </p>
              </li>
            ))}
          </ul>
          <Button size="lg" onClick={onClose}>
            Ajustar pedido
          </Button>
        </>
      );
    case "no_autorizado":
      return (
        <>
          <ErrorState title="Sesión no válida" description={result.message} />
          <Link href="/login" className="text-center font-semibold text-primary-text underline">
            Ir a iniciar sesión
          </Link>
        </>
      );
    case "validacion":
      return (
        <>
          <ErrorState title="Revise el cobro" description={result.message} />
          <Button size="lg" onClick={onRetry}>
            Corregir
          </Button>
        </>
      );
    default:
      return (
        <RetryPanel
          title="No se pudo cobrar"
          description={`${result.message} Reintentar es seguro: usa la misma clave de cobro y la venta no se duplica.`}
          onResubmit={onResubmit}
          onBack={onRetry}
        />
      );
  }
}

/** Mensaje de fidelidad tras la venta: canje aplicado, compra sumada o premio ganado. */
function LoyaltyMessage({ result }: { result: Extract<CheckoutResult, { ok: true }> }) {
  const l = result.loyalty;
  if (!l) return null;
  return (
    <div className="flex flex-col gap-2" data-num>
      {l.redeemedNow && result.loyaltyDiscountCents > 0 && (
        <p className="rounded-[1.1rem] bg-accent p-3 font-semibold text-on-accent">
          Helado gratis canjeado: −{formatCents(result.loyaltyDiscountCents)}
        </p>
      )}
      {l.earnedNow ? (
        <p role="status" className="vp-pop rounded-[1.1rem] bg-success-bg p-3 font-semibold text-success">
          ¡Ganó un helado gratis para su próxima compra!
        </p>
      ) : (
        <p role="status" className="rounded-[1.1rem] bg-surface-2 p-3">
          Suma 1 compra: ahora <strong>{l.cycle} de {l.every}</strong>
        </p>
      )}
    </div>
  );
}

/** Envoltorio que lanza las chispas una vez al montarse (venta cerrada). */
function Celebration({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) burst(ref.current);
  }, []);
  return (
    <div ref={ref} className="relative py-2">
      {children}
    </div>
  );
}
