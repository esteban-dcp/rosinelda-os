"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/feedback";
import { Field } from "@/components/ui/field";
import { formatCents } from "@/components/ui/format";
import { cn } from "@/components/ui/cn";
import type { Totals } from "@/lib/domain/totals";
import { checkout } from "./actions";
import { centsToInput, changeFor, parseCash, QUICK_BILLS_CENTS, REFERENCE_RE, toCheckoutLines, type Cart } from "./cart";
import type { CheckoutResult, CustomerView, PaymentMethod } from "./types";

type Phase =
  | { name: "form" }
  | { name: "busy" }
  | { name: "done"; result: CheckoutResult }
  | { name: "neterr" };

const METHODS: { id: PaymentMethod; label: string; icon: string }[] = [
  { id: "efectivo", label: "Efectivo", icon: "💵" },
  { id: "tarjeta", label: "Tarjeta", icon: "💳" },
  { id: "transferencia", label: "Transferencia", icon: "🏦" },
];

type Props = {
  open: boolean;
  /** Cierra el diálogo (si la venta ya se cerró, el padre también inicia el pedido nuevo). */
  onClose: () => void;
  cart: Cart;
  totals: Totals | null;
  customer: CustomerView | null;
  /** Misma clave en todos los reintentos del mismo carrito: el servidor no duplica la venta. */
  idempotencyKey: string;
  rejectLast4: string[];
  onSold: () => void;
  onStale: () => void;
};

export function PaymentDialog({ open, onClose, ...rest }: Props) {
  const [closable, setClosable] = useState(true);
  return (
    <Dialog open={open} onClose={closable ? onClose : undefined} title="Cobrar pedido" className="max-w-xl">
      {open && <Body {...rest} onClose={onClose} onClosable={setClosable} />}
    </Dialog>
  );
}

function Body({
  cart,
  totals,
  customer,
  idempotencyKey,
  rejectLast4,
  onSold,
  onStale,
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
        idempotencyKey,
      });
      if (result.ok) onSold();
      else if (result.kind === "sin_stock") onStale();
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
          onClose={onClose}
        />
      </div>
    );
  }

  if (phase.name === "neterr") {
    return (
      <div ref={focusRef} tabIndex={-1} className="flex flex-col gap-3 outline-none">
        <ErrorState
          title="No se pudo conectar"
          description="No sabemos si el cobro se registró. Puede reintentar con seguridad: la venta no se duplica y, si ya se había cobrado, se mostrará la misma factura."
          onRetry={() => void submit()}
        />
        <Button variant="secondary" onClick={() => setPhase({ name: "form" })}>
          Volver al cobro
        </Button>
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
      <p className="flex items-baseline justify-between rounded-md bg-surface-2 p-3" aria-live="polite">
        <span className="font-semibold">Total a cobrar</span>
        <span className="font-display text-3xl font-bold text-primary-text">{formatCents(total)}</span>
      </p>

      <fieldset className="flex flex-col gap-2" disabled={busy}>
        <legend className="mb-1 text-sm font-semibold">Método de pago</legend>
        <div className="grid grid-cols-3 gap-2">
          {METHODS.map((m) => (
            <label
              key={m.id}
              className={cn(
                "flex min-h-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-line-strong bg-surface p-2 text-center font-semibold has-checked:border-primary has-checked:bg-primary has-checked:text-on-primary has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus",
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
              <span aria-hidden className="text-2xl">
                {m.icon}
              </span>
              {m.label}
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
              <Button key={c} variant="secondary" disabled={busy} onClick={() => setCashText(centsToInput(c))}>
                ${c / 100}
              </Button>
            ))}
            <Button variant="secondary" disabled={busy} onClick={() => setCashText(centsToInput(total))}>
              Exacto
            </Button>
          </div>
          <p aria-live="polite" className="text-lg font-bold">
            {received === null ? (
              <span className="text-muted">Ingrese el efectivo recibido.</span>
            ) : change !== null ? (
              <span className="text-success">Vuelto: {formatCents(change)}</span>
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

      <Button type="submit" size="lg" loading={busy} disabled={!valid}>
        {method === "transferencia" && !confirmed ? "Registrar transferencia pendiente" : `Cobrar ${formatCents(total)}`}
      </Button>
      <Button variant="ghost" onClick={onClose} disabled={busy}>
        Cancelar
      </Button>
    </form>
  );
}

function Result({ result, onRetry, onClose }: { result: CheckoutResult; onRetry: () => void; onClose: () => void }) {
  if (result.ok) {
    return (
      <>
        <div role="status" className="flex flex-col gap-1 rounded-md bg-success-bg p-4 text-success">
          <p className="font-display text-2xl font-bold">Venta registrada</p>
          <p className="text-lg font-semibold">Factura {result.invoiceLabel}</p>
          {result.replayed && (
            <p className="text-sm font-normal">Venta ya registrada, factura {result.invoiceLabel}</p>
          )}
        </div>
        <dl className="flex flex-col gap-1">
          <div className="flex justify-between">
            <dt className="text-muted">Total cobrado</dt>
            <dd className="text-xl font-bold">{formatCents(result.totalCents)}</dd>
          </div>
          {result.method === "efectivo" && (
            <div className="flex justify-between">
              <dt className="text-muted">Vuelto</dt>
              <dd className="text-xl font-bold">{formatCents(result.changeCents)}</dd>
            </div>
          )}
        </dl>
        <Link
          href={`/panel/facturas/${result.invoiceId}`}
          className="inline-flex min-h-14 items-center justify-center rounded-md border border-line-strong bg-surface px-6 text-lg font-semibold text-ink hover:bg-surface-2 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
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
          <div role="alert" className={cn("flex flex-col gap-1 rounded-md p-4", result.kind === "rechazado" ? "bg-error-bg text-error" : "bg-warning-bg text-warning")}>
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
        <>
          <ErrorState title="No se pudo cobrar" description={result.message} onRetry={onRetry} />
          <Button variant="ghost" onClick={onClose}>
            Volver al pedido
          </Button>
        </>
      );
  }
}
