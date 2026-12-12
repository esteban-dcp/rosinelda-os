"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { ProductVisual } from "@/components/product-visual";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Dialog } from "@/components/ui/dialog";
import { formatCents } from "@/components/ui/format";
import { CheckIcon, MinusIcon, PlusIcon } from "@/components/ui/icons";
import type { PosProduct } from "@/lib/services/pos-catalog";
import { BuiltIcecream } from "./built-icecream";
import {
  availableFor,
  baseOf,
  BUILDER_STEPS,
  builderLines,
  builderTotalCents,
  changeFlavor,
  changeTopping,
  chooseBase,
  flavorMax,
  initialSelection,
  MAX_TOPPING_QTY,
  scoopCount,
  scoopStack,
  STEP_LABELS,
  stepIssue,
  toppingMax,
  validateSelection,
  type BuilderCatalog,
  type BuilderStep,
  type Selection,
} from "./builder-core";
import type { Cart } from "./cart";

const stepBtn =
  "press inline-flex size-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50";

/**
 * Asistente "Armar helado": base → sabores → toppings → resumen. Diálogo en escritorio/tablet y
 * hoja inferior en celular. Al terminar entrega la selección; el POS la convierte en líneas de
 * carrito por componente (addBuildToCart). Se monta de nuevo cada vez que se abre (key en el padre).
 */
export function BuilderDialog({
  open,
  onClose,
  catalog,
  cart,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  catalog: BuilderCatalog;
  cart: Cart;
  /** Devuelve un mensaje de error si no se pudo agregar (p. ej. cambió el stock). */
  onAdd: (sel: Selection) => string | null;
}) {
  const [step, setStep] = useState<BuilderStep>("base");
  const [sel, setSel] = useState<Selection>(() => initialSelection(catalog, cart));
  const [error, setError] = useState<{ message: string; n: number } | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  const index = BUILDER_STEPS.indexOf(step);
  const base = baseOf(sel, catalog);
  const scoops = scoopCount(sel);
  const total = builderTotalCents(sel, catalog);
  const lines = builderLines(sel, catalog);
  const nameOf = new Map([...catalog.flavors, ...catalog.toppings].map((p) => [p.id, p.name]));

  // Al cambiar de paso, el foco va al título del paso (teclado y lector de pantalla).
  useEffect(() => {
    if (moved.current) headingRef.current?.focus();
  }, [step]);

  function update(next: Selection) {
    setError(null);
    setSel(next);
  }

  function go(to: BuilderStep) {
    setError(null);
    moved.current = true;
    setStep(to);
  }

  function fail(message: string) {
    setError((e) => ({ message, n: (e?.n ?? 0) + 1 }));
  }

  function next() {
    const issue = stepIssue(step, sel, catalog, cart);
    if (issue) {
      if (issue.step !== step) go(issue.step);
      fail(issue.message);
      return;
    }
    if (step === "resumen") {
      const err = onAdd(sel);
      if (err) fail(err);
      return;
    }
    go(BUILDER_STEPS[index + 1]);
  }

  /** Se puede saltar a un paso si los anteriores están completos. */
  const reachable = (i: number) => i <= index || stepIssue(BUILDER_STEPS[i - 1], sel, catalog, cart) === null;

  const visualKind = (p: PosProduct) =>
    catalog.flavors.includes(p) ? "sabor" : catalog.toppings.includes(p) ? "topping" : (catalog.bases.find((b) => b.product === p)?.kind ?? "cono");

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Armar helado"
      sheet
      className="max-h-[94dvh] overflow-y-auto overscroll-contain sm:max-w-4xl max-sm:mb-0 max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none"
    >
      {/* Indicador de pasos: también navega a pasos ya alcanzables. */}
      <nav aria-label="Pasos para armar el helado" className="-mt-1">
        <p className="sr-only" aria-live="polite">
          Paso {index + 1} de {BUILDER_STEPS.length}: {STEP_LABELS[step]}
        </p>
        <ol className="grid grid-cols-4 gap-1.5">
          {BUILDER_STEPS.map((s, i) => {
            const done = i < index;
            const current = s === step;
            return (
              <li key={s}>
                <button
                  type="button"
                  aria-current={current ? "step" : undefined}
                  disabled={!reachable(i)}
                  onClick={() => go(s)}
                  className={cn(
                    "press flex min-h-11 w-full items-center justify-center gap-1.5 rounded-pill px-2 text-sm font-semibold focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50 sm:text-base",
                    current ? "bg-primary text-on-primary shadow-1" : done ? "bg-brand-1-soft text-primary-text" : "bg-surface-2 text-muted",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                      current ? "bg-on-primary/20" : done ? "bg-surface" : "bg-surface",
                    )}
                    data-num
                  >
                    {done ? <CheckIcon width={14} height={14} /> : i + 1}
                  </span>
                  <span className={cn(!current && "max-sm:sr-only")}>{STEP_LABELS[s]}</span>
                  {done && <span className="sr-only"> (completo)</span>}
                </button>
              </li>
            );
          })}
        </ol>
        <div aria-hidden className="mt-2 h-1 overflow-hidden rounded-pill bg-surface-2">
          <div className="bld-progress h-full rounded-pill bg-brand-1" style={{ transform: `scaleX(${(index + 1) / BUILDER_STEPS.length})` }} />
        </div>
      </nav>

      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_15rem] sm:items-start">
        {/* Vista previa + total en vivo (arriba en celular, a la derecha en tablet/escritorio). */}
        <aside
          aria-label="Tu helado"
          className="sticky top-0 z-10 flex items-center gap-3 rounded-[1.4rem] bg-surface-2 p-3 shadow-1 sm:order-2 sm:shadow-none sm:flex-col sm:items-stretch sm:p-4"
        >
          <BuiltIcecream
            baseKind={base?.kind ?? null}
            scoops={scoopStack(sel).map((id) => nameOf.get(id) ?? "")}
            toppings={Object.entries(sel.toppings).map(([id, qty]) => ({ name: nameOf.get(id) ?? "", qty }))}
            className="h-28 w-24 shrink-0 text-muted sm:mx-auto sm:h-56 sm:w-48"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold leading-tight">{base ? base.product.name : "Sin base"}</p>
            <p className="text-sm text-muted" data-num>
              {scoops} de {base?.maxScoops ?? 0} bolas
              {Object.keys(sel.toppings).length > 0 && ` · ${Object.values(sel.toppings).reduce((a, b) => a + b, 0)} topping(s)`}
            </p>
            <p className="mt-1 flex items-baseline justify-between gap-2 sm:mt-3 sm:border-t sm:border-line sm:pt-3">
              <span className="text-sm font-semibold text-muted">Total</span>
              <span className="font-display text-2xl font-bold sm:text-3xl" aria-live="polite" aria-atomic="true">
                <span className="sr-only">Total del helado: </span>
                <AnimatedNumber value={total} format={formatCents} />
              </span>
            </p>
          </div>
        </aside>

        <section aria-labelledby="bld-step-title" className="flex min-w-0 flex-col gap-3 sm:order-1">
          <div key={step} className="vp-rise flex flex-col gap-3">
            {step === "base" && (
              <>
                <StepHeading refEl={headingRef} title="Elija la base" hint="Cono o copa: cada base tiene su tope de bolas." />
                {catalog.bases.every((b) => availableFor(b.product, cart) < 1) ? (
                  <p role="alert" className="rounded-md bg-warning-bg p-3 font-semibold text-warning">
                    No quedan conos ni copas con stock. Repóngalos en Inventario para armar helados.
                  </p>
                ) : (
                  <div role="radiogroup" aria-labelledby="bld-step-title" className="grid grid-cols-2 gap-2.5 md:grid-cols-3">
                    {catalog.bases.map((b) => {
                      const left = availableFor(b.product, cart);
                      const checked = sel.baseId === b.product.id;
                      return (
                        <label
                          key={b.product.id}
                          className={cn(
                            "press relative flex min-h-11 cursor-pointer flex-col items-center gap-1 rounded-[1.2rem] border-2 bg-surface p-3 text-center has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50",
                            checked ? "border-primary-brand bg-brand-1-soft" : "border-line hover:border-line-strong",
                          )}
                        >
                          <input
                            type="radio"
                            name="bld-base"
                            className="sr-only"
                            checked={checked}
                            disabled={left < 1}
                            onChange={() => update(chooseBase(sel, catalog, cart, b.product.id))}
                          />
                          {checked && (
                            <span aria-hidden className="vp-pop absolute right-2 top-2 inline-flex size-6 items-center justify-center rounded-full bg-primary text-on-primary">
                              <CheckIcon width={14} height={14} />
                            </span>
                          )}
                          <Thumb p={b.product} kind={b.kind} className="size-20" />
                          <span className="font-semibold leading-tight">{b.product.name}</span>
                          <span className="text-sm text-muted">
                            <span className="font-display text-base font-bold text-primary-text" data-num>
                              {formatCents(b.product.priceCents)}
                            </span>{" "}
                            · hasta {b.maxScoops} bolas
                          </span>
                          {left < 1 && <span className="rounded-pill bg-error-bg px-2 py-0.5 text-sm font-bold text-error">Agotado</span>}
                        </label>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {step === "sabores" && (
              <>
                <StepHeading
                  refEl={headingRef}
                  title="Elija los sabores"
                  hint={base ? `${base.product.name}: de 1 a ${base.maxScoops} bolas. Precio por bola.` : "Elija primero una base."}
                  aside={
                    <span
                      className={cn(
                        "rounded-pill px-3 py-1 text-sm font-bold",
                        base && scoops >= base.maxScoops ? "bg-brand-1-soft text-primary-text" : "bg-surface-2 text-ink",
                      )}
                      data-num
                    >
                      {scoops}/{base?.maxScoops ?? 0} bolas
                    </span>
                  }
                />
                <QtyGrid
                  items={catalog.flavors}
                  qtyOf={(id) => sel.flavors[id] ?? 0}
                  maxOf={(id) => flavorMax(sel, catalog, cart, id)}
                  outOf={(p) => availableFor(p, cart) < 1}
                  unit="bola"
                  kind="sabor"
                  onChange={(id, d) => update(changeFlavor(sel, catalog, cart, id, d))}
                />
              </>
            )}

            {step === "toppings" && (
              <>
                <StepHeading refEl={headingRef} title="Toppings (opcional)" hint={`Hasta ${MAX_TOPPING_QTY} porciones de cada uno. Puede seguir sin toppings.`} />
                {catalog.toppings.length === 0 ? (
                  <p className="rounded-md bg-surface-2 p-3 text-muted">No hay toppings activos en el catálogo.</p>
                ) : (
                  <QtyGrid
                    items={catalog.toppings}
                    qtyOf={(id) => sel.toppings[id] ?? 0}
                    maxOf={(id) => toppingMax(catalog, cart, id)}
                    outOf={(p) => availableFor(p, cart) < 1}
                    unit="porción"
                    kind="topping"
                    onChange={(id, d) => update(changeTopping(sel, catalog, cart, id, d))}
                  />
                )}
              </>
            )}

            {step === "resumen" && (
              <>
                <StepHeading refEl={headingRef} title="Resumen" hint="Se agrega al pedido como una línea por componente." />
                <ul className="flex flex-col divide-y divide-line rounded-[1.2rem] border border-line bg-surface">
                  {lines.map((l) => (
                    <li key={l.product.id} className="flex items-center gap-3 p-2.5">
                      <Thumb p={l.product} kind={visualKind(l.product)} className="size-11 rounded-[0.7rem] bg-surface-2" />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold leading-tight">
                          {l.product.name}
                          {l.qty > 1 && <span className="text-muted" data-num> × {l.qty}</span>}
                        </p>
                        <p className="text-sm text-muted" data-num>
                          {l.role === "base" ? "Base" : l.role === "sabor" ? "Sabor" : "Topping"} · {formatCents(l.product.priceCents)} c/u
                        </p>
                      </div>
                      <span className="font-display text-lg font-bold" data-num>
                        {formatCents(l.product.priceCents * l.qty)}
                      </span>
                    </li>
                  ))}
                  <li className="flex items-baseline justify-between gap-3 p-3">
                    <span className="font-semibold">Total del helado</span>
                    <span className="font-display text-2xl font-bold" data-num>
                      {formatCents(total)}
                    </span>
                  </li>
                </ul>
                <p className="text-sm text-muted">Precio sin IVA. Las promociones y el IVA se calculan en el pedido.</p>
                {validateSelection(sel, catalog, cart) === null && (
                  <p className="text-sm text-muted">
                    Revise y toque <strong className="text-ink">Agregar al pedido</strong>.
                  </p>
                )}
              </>
            )}
          </div>
        </section>
      </div>

      {/* Pie fijo: siempre a mano en celular aunque la lista sea larga. */}
      <div className="sticky bottom-0 -mx-6 -mb-6 mt-1 flex flex-col gap-2 border-t border-line bg-surface px-6 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {error && (
          <p key={error.n} role="alert" className="vp-shake rounded-md bg-error-bg px-3 py-2 font-semibold text-error">
            {error.message}
          </p>
        )}
        <div className="flex gap-2">
          <Button variant="secondary" size="lg" className="flex-1 sm:flex-none" onClick={() => (index === 0 ? onClose() : go(BUILDER_STEPS[index - 1]))}>
            {index === 0 ? "Cancelar" : "Atrás"}
          </Button>
          <Button size="lg" className="vp-sheen flex-[2] sm:ml-auto sm:min-w-64 sm:flex-none" onClick={next} icon={step === "resumen" ? <PlusIcon /> : undefined}>
            {step === "resumen" ? (
              <>
                Agregar<span className="max-sm:sr-only"> al pedido</span> · <span data-num>{formatCents(total)}</span>
              </>
            ) : step === "toppings" && Object.keys(sel.toppings).length === 0 ? (
              "Sin toppings, seguir"
            ) : (
              "Siguiente"
            )}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function StepHeading({
  refEl,
  title,
  hint,
  aside,
}: {
  refEl: RefObject<HTMLHeadingElement | null>;
  title: string;
  hint: string;
  aside?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <h3 id="bld-step-title" ref={refEl} tabIndex={-1} className="font-display text-xl font-semibold outline-none">
          {title}
        </h3>
        <p className="text-sm text-muted">{hint}</p>
      </div>
      {aside}
    </div>
  );
}

function Thumb({ p, kind, className }: { p: PosProduct; kind: string; className?: string }) {
  return (
    <span className={cn("relative block shrink-0 overflow-hidden", className)}>
      {p.imageUrl ? (
        <Image src={p.imageUrl} alt="" fill sizes="80px" className="object-cover" />
      ) : (
        <ProductVisual name={p.name} categoryKind={kind} className="size-full" />
      )}
    </span>
  );
}

/** Rejilla de productos con stepper táctil (− cantidad +), botones de 44 px. */
function QtyGrid({
  items,
  qtyOf,
  maxOf,
  outOf,
  unit,
  kind,
  onChange,
}: {
  items: PosProduct[];
  qtyOf: (id: string) => number;
  maxOf: (id: string) => number;
  outOf: (p: PosProduct) => boolean;
  unit: string;
  kind: string;
  onChange: (id: string, delta: number) => void;
}) {
  return (
    <ul className="grid grid-cols-2 gap-2.5 lg:grid-cols-3">
      {items.map((p) => {
        const qty = qtyOf(p.id);
        const out = outOf(p);
        const canAdd = qty < maxOf(p.id);
        return (
          <li
            key={p.id}
            className={cn(
              "flex flex-col gap-2 rounded-[1.2rem] border-2 bg-surface p-2.5",
              qty > 0 ? "border-primary-brand bg-brand-1-soft" : "border-line",
              out && "opacity-55",
            )}
          >
            <div className="flex items-center gap-2">
              <Thumb p={p} kind={kind} className="size-14 rounded-full bg-surface-2" />
              <div className="min-w-0">
                <p className="font-semibold leading-tight">{p.name}</p>
                <p className="text-sm text-muted">
                  <span className="font-bold text-primary-text" data-num>
                    {formatCents(p.priceCents)}
                  </span>{" "}
                  / {unit}
                </p>
                {out && <span className="mt-0.5 inline-block rounded-pill bg-error-bg px-2 py-0.5 text-xs font-bold text-error">Sin stock</span>}
              </div>
            </div>
            <div role="group" aria-label={`Cantidad de ${p.name}`} className="flex items-center justify-between rounded-pill bg-surface-2 p-0.5">
              <button type="button" className={cn(stepBtn, "text-ink hover:bg-surface")} disabled={qty < 1} onClick={() => onChange(p.id, -1)} aria-label={`Quitar una ${unit} de ${p.name}`}>
                <MinusIcon width={20} height={20} />
              </button>
              <span key={qty} className={cn("min-w-8 text-center font-display text-xl font-bold", qty > 0 && "vp-pop")} data-num>
                {qty}
                <span className="sr-only"> de {p.name}</span>
              </span>
              <button
                type="button"
                className={cn(stepBtn, "bg-primary text-on-primary shadow-1 hover:brightness-110")}
                disabled={!canAdd}
                onClick={() => onChange(p.id, 1)}
                aria-label={`Agregar una ${unit} de ${p.name}`}
              >
                <PlusIcon width={20} height={20} />
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
