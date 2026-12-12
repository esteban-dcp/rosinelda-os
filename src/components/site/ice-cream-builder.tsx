"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import { ProductVisual } from "@/components/product-visual";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { cn } from "@/components/ui/cn";
import { formatCents } from "@/components/ui/format";
import { CheckIcon, MinusIcon, PlusIcon } from "@/components/ui/icons";
import { BuiltIcecream } from "@/app/panel/pos/built-icecream";
import {
  baseOf,
  builderCatalog,
  builderLines,
  builderTotalCents,
  changeFlavor,
  changeTopping,
  chooseBase,
  describeBuild,
  EMPTY_SELECTION,
  flavorMax,
  MAX_TOPPING_QTY,
  scoopCount,
  scoopStack,
  stepIssue,
  toppingMax,
  type BuilderStep,
  type Selection,
} from "@/app/panel/pos/builder-core";
import type { PosCategory, PosProduct } from "@/lib/services/pos-catalog";
import { ArrowIcon, PinIcon } from "./icons";
import { Price } from "./price";

/** El sitio no vende: solo arma. Mismo núcleo que el POS (builder-core) con un pedido vacío. */
const NO_CART: [] = [];
const STEPS = ["base", "sabores", "toppings"] as const satisfies readonly BuilderStep[];
type Step = (typeof STEPS)[number];
const STEP_LABEL: Record<Step, string> = { base: "Recipiente", sabores: "Sabores", toppings: "Toppings" };

const stepBtn =
  "press inline-flex size-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50";

export function IceCreamBuilder({ categories }: { categories: PosCategory[] }) {
  const cat = useMemo(() => builderCatalog(categories), [categories]);
  const [step, setStep] = useState<Step>("base");
  const [sel, setSel] = useState<Selection>(EMPTY_SELECTION);
  const [hint, setHint] = useState<{ text: string; n: number } | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  useEffect(() => {
    if (moved.current) headingRef.current?.focus({ preventScroll: true });
  }, [step]);

  const index = STEPS.indexOf(step);
  const base = baseOf(sel, cat);
  const scoops = scoopCount(sel);
  const total = builderTotalCents(sel, cat);
  const lines = builderLines(sel, cat);
  const nameOf = new Map([...cat.flavors, ...cat.toppings].map((p) => [p.id, p.name]));
  const summary = describeBuild(sel, cat);
  const ready = stepIssue("toppings", sel, cat, NO_CART) === null;

  function update(next: Selection) {
    setHint(null);
    setSel(next);
  }
  function go(to: Step) {
    setHint(null);
    moved.current = true;
    setStep(to);
  }
  function next() {
    const issue = stepIssue(step, sel, cat, NO_CART);
    if (issue) {
      setHint((h) => ({ text: issue.message.replace("Elija", "Elige"), n: (h?.n ?? 0) + 1 }));
      if (issue.step !== step && (STEPS as readonly string[]).includes(issue.step)) go(issue.step as Step);
      return;
    }
    if (index < STEPS.length - 1) go(STEPS[index + 1]!);
    else document.getElementById("arma-resumen")?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
  const reachable = (i: number) => i <= index || stepIssue(STEPS[i - 1]!, sel, cat, NO_CART) === null;

  return (
    <div className="mt-10 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
      {/* Vista previa: arriba en celular, columna fija a la derecha en escritorio */}
      <aside
        id="arma-resumen"
        aria-labelledby="arma-tu-helado-tu"
        className="rounded-[2rem] bg-surface p-4 shadow-lift ring-1 ring-line sm:p-5 lg:sticky lg:top-24 lg:order-2"
      >
        <div className="flex items-center gap-4 lg:flex-col lg:items-stretch">
          <div className="relative grid shrink-0 place-items-center rounded-[1.5rem] bg-brand-2-soft p-2 lg:p-4">
            <span aria-hidden className="absolute inset-x-6 bottom-3 h-3 rounded-full bg-brand-2/40 blur-sm" />
            <BuiltIcecream
              baseKind={base?.kind ?? null}
              scoops={scoopStack(sel).map((id) => nameOf.get(id) ?? "")}
              toppings={Object.entries(sel.toppings).map(([id, qty]) => ({ name: nameOf.get(id) ?? "", qty }))}
              className="relative h-32 w-28 text-muted sm:h-40 sm:w-36 lg:h-64 lg:w-56"
            />
          </div>
          <div className="min-w-0 flex-1">
            <h3 id="arma-tu-helado-tu" className="text-xs font-bold uppercase tracking-[0.14em] text-muted">
              Tu helado
            </h3>
            <p className="mt-1 font-semibold leading-snug" aria-live="polite">
              {summary}
            </p>
            <p className="mt-3 flex items-baseline justify-between gap-2 border-t-2 border-dashed border-line pt-3">
              <span className="text-sm font-semibold text-muted">Total</span>
              <span className="font-display text-4xl font-extrabold tracking-tight text-primary-text" aria-live="polite" aria-atomic="true">
                <span className="sr-only">Precio de tu helado: </span>
                <AnimatedNumber value={total} format={formatCents} duration={300} />
              </span>
            </p>
            <p className="text-xs text-muted">Precio sin IVA, igual que en la carta.</p>
          </div>
        </div>

        {lines.length > 0 && (
          <ul className="mt-4 hidden flex-col gap-1 text-sm lg:flex">
            {lines.map((l) => (
              <li key={l.product.id} className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate">
                  {l.product.name}
                  {l.qty > 1 && <span className="text-muted" data-num> × {l.qty}</span>}
                </span>
                <span className="shrink-0 tabular-nums text-muted">{formatCents(l.product.priceCents * l.qty)}</span>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-4 flex flex-col gap-2">
          <a
            href="#visitanos"
            className={cn(
              "press group inline-flex min-h-13 items-center justify-between gap-3 rounded-pill pl-5 pr-1.5 text-base font-semibold shadow-2 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus",
              ready ? "bg-primary text-on-primary hover:brightness-110" : "bg-surface-2 text-ink ring-1 ring-line-strong",
            )}
          >
            <span className="inline-flex items-center gap-2">
              <PinIcon />
              Visítanos · Cómo llegar
            </span>
            <span className={cn("inline-flex size-10 items-center justify-center rounded-full", ready ? "bg-on-primary/15" : "bg-surface")}>
              <ArrowIcon />
            </span>
          </a>
          {(sel.baseId || scoops > 0) && (
            <button
              type="button"
              onClick={() => {
                update(EMPTY_SELECTION);
                go("base");
              }}
              className="press inline-flex min-h-11 items-center justify-center rounded-pill text-sm font-semibold text-primary-text underline decoration-2 underline-offset-4 focus-visible:outline-3 focus-visible:outline-focus"
            >
              Empezar de nuevo
            </button>
          )}
        </div>
      </aside>

      <div className="flex min-w-0 flex-col gap-4 lg:order-1">
        <nav aria-label="Pasos para armar tu helado">
          <ol className="grid grid-cols-3 gap-2">
            {STEPS.map((s, i) => {
              const current = s === step;
              const done = i < index;
              return (
                <li key={s}>
                  <button
                    type="button"
                    aria-current={current ? "step" : undefined}
                    disabled={!reachable(i)}
                    onClick={() => go(s)}
                    className={cn(
                      "press flex min-h-12 w-full items-center justify-center gap-2 rounded-pill px-2 text-sm font-bold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-70 sm:text-base",
                      current ? "bg-primary text-on-primary shadow-2" : done ? "bg-brand-1-soft text-primary-text" : "bg-surface text-ink ring-1 ring-line",
                    )}
                  >
                    <span
                      aria-hidden
                      className={cn("inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs", current ? "bg-on-primary/20" : "bg-surface-2")}
                      data-num
                    >
                      {done ? <CheckIcon width={14} height={14} /> : i + 1}
                    </span>
                    {STEP_LABEL[s]}
                    {done && <span className="sr-only"> (listo)</span>}
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <div key={step} className="vp-rise flex flex-col gap-3">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h3 ref={headingRef} tabIndex={-1} className="font-display text-2xl font-bold outline-none sm:text-3xl">
                {step === "base" ? "1. Elige el recipiente" : step === "sabores" ? "2. Elige de 1 a " + (base?.maxScoops ?? 4) + " bolas" : "3. ¿Algún topping?"}
              </h3>
              <p className="text-muted">
                {step === "base"
                  ? "Cono crocante o copa: cada uno sostiene su número de bolas."
                  : step === "sabores"
                    ? "Helado de paila hecho a mano. Precio por bola."
                    : `Opcional. Hasta ${MAX_TOPPING_QTY} porciones de cada uno.`}
              </p>
            </div>
            {step === "sabores" && (
              <span className="rounded-pill bg-surface px-3 py-1 text-sm font-bold ring-1 ring-line" data-num aria-live="polite">
                {scoops}/{base?.maxScoops ?? 0} bolas
              </span>
            )}
          </div>

          {step === "base" && (
            <div role="radiogroup" aria-label="Recipiente" className="grid grid-cols-2 gap-3 md:grid-cols-3">
              {cat.bases.map((b) => {
                const checked = sel.baseId === b.product.id;
                return (
                  <label
                    key={b.product.id}
                    className={cn(
                      "press relative flex cursor-pointer flex-col items-center gap-1 rounded-[1.5rem] border-2 bg-surface p-3 text-center shadow-1 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus",
                      checked ? "border-primary-brand bg-brand-1-soft" : "border-transparent hover:border-line-strong",
                    )}
                  >
                    <input type="radio" name="arma-base" className="sr-only" checked={checked} onChange={() => update(chooseBase(sel, cat, NO_CART, b.product.id))} />
                    {checked && (
                      <span aria-hidden className="vp-pop absolute right-2.5 top-2.5 inline-flex size-7 items-center justify-center rounded-full bg-primary text-on-primary">
                        <CheckIcon width={16} height={16} />
                      </span>
                    )}
                    <Thumb p={b.product} kind={b.kind} className="size-24" />
                    <span className="font-display text-lg font-bold leading-tight">{b.product.name}</span>
                    <span className="text-sm text-muted">
                      <Price cents={b.product.priceCents} className="text-lg text-primary-text" /> · hasta {b.maxScoops} bolas
                    </span>
                  </label>
                );
              })}
            </div>
          )}

          {step === "sabores" && (
            <QtyList
              items={cat.flavors}
              kind="sabor"
              unit="bola"
              qtyOf={(id) => sel.flavors[id] ?? 0}
              maxOf={(id) => flavorMax(sel, cat, NO_CART, id)}
              onChange={(id, d) => update(changeFlavor(sel, cat, NO_CART, id, d))}
            />
          )}

          {step === "toppings" &&
            (cat.toppings.length === 0 ? (
              <p className="rounded-[1.25rem] bg-surface p-4 text-muted">Hoy no hay toppings en la carta.</p>
            ) : (
              <QtyList
                items={cat.toppings}
                kind="topping"
                unit="porción"
                qtyOf={(id) => sel.toppings[id] ?? 0}
                maxOf={(id) => toppingMax(cat, NO_CART, id)}
                onChange={(id, d) => update(changeTopping(sel, cat, NO_CART, id, d))}
              />
            ))}
        </div>

        {/* Barra de pasos: pegada abajo mientras se recorre la sección (a mano con el pulgar). */}
        <div className="sticky bottom-0 z-10 -mx-4 mt-1 flex flex-col gap-2 border-t border-line bg-brand-2-soft/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-md sm:mx-0 sm:rounded-pill sm:border sm:px-2 sm:py-2">
          {hint && (
            <p key={hint.n} role="alert" className="vp-shake rounded-pill bg-error-bg px-4 py-2 text-center font-semibold text-error">
              {hint.text}
            </p>
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => index > 0 && go(STEPS[index - 1]!)}
              disabled={index === 0}
              className="press inline-flex min-h-12 items-center rounded-pill bg-surface px-5 font-semibold text-ink ring-1 ring-line-strong focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-70"
            >
              Atrás
            </button>
            {/* Celular: el helado y su precio siguen a la vista mientras se eligen sabores. */}
            <div aria-hidden className="ml-auto flex items-center gap-1.5 lg:hidden">
              <BuiltIcecream
                baseKind={base?.kind ?? null}
                scoops={scoopStack(sel).map((id) => nameOf.get(id) ?? "")}
                toppings={Object.entries(sel.toppings).map(([id, qty]) => ({ name: nameOf.get(id) ?? "", qty }))}
                className="h-12 w-10 text-muted"
              />
              <p className="text-right text-sm leading-tight text-muted">
                Total
                <span className="block font-display text-xl font-bold text-ink" data-num>
                  {formatCents(total)}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={next}
              className="press inline-flex min-h-12 items-center gap-2 rounded-pill bg-primary px-5 font-semibold text-on-primary shadow-2 hover:brightness-110 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus lg:ml-auto"
            >
              {step === "toppings" ? (Object.keys(sel.toppings).length ? "Ver mi helado" : "Sin toppings, listo") : "Siguiente"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Thumb({ p, kind, className }: { p: PosProduct; kind: string; className?: string }) {
  return (
    <span className={cn("relative block shrink-0 overflow-hidden", className)}>
      {p.imageUrl ? (
        <Image src={p.imageUrl} alt="" fill sizes="96px" className="rounded-[1rem] object-cover" />
      ) : (
        <ProductVisual name={p.name} categoryKind={kind} className="size-full" />
      )}
    </span>
  );
}

/** Lista de sabores/toppings con stepper táctil (− cantidad +) de 44 px. */
function QtyList({
  items,
  kind,
  unit,
  qtyOf,
  maxOf,
  onChange,
}: {
  items: PosProduct[];
  kind: string;
  unit: string;
  qtyOf: (id: string) => number;
  maxOf: (id: string) => number;
  onChange: (id: string, delta: number) => void;
}) {
  return (
    <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
      {items.map((p) => {
        const qty = qtyOf(p.id);
        return (
          <li
            key={p.id}
            className={cn(
              "flex items-center gap-3 rounded-[1.4rem] border-2 bg-surface p-2.5 shadow-1 transition-colors duration-[var(--dur-2)]",
              qty > 0 ? "border-primary-brand bg-brand-1-soft" : "border-transparent",
            )}
          >
            <Thumb p={p} kind={kind} className="size-14 rounded-full bg-surface-2" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold leading-tight">{p.name}</p>
              <p className="text-sm text-muted">
                <span className="font-bold text-primary-text" data-num>
                  {formatCents(p.priceCents)}
                </span>{" "}
                / {unit}
              </p>
            </div>
            <div role="group" aria-label={`Cantidad de ${p.name}`} className="flex shrink-0 items-center rounded-pill bg-surface-2 p-0.5">
              <button type="button" className={cn(stepBtn, "text-ink hover:bg-surface")} disabled={qty < 1} onClick={() => onChange(p.id, -1)} aria-label={`Quitar una ${unit} de ${p.name}`}>
                <MinusIcon width={20} height={20} />
              </button>
              <span key={qty} className={cn("min-w-7 text-center font-display text-lg font-bold", qty > 0 && "vp-pop")} data-num>
                {qty}
                <span className="sr-only"> de {p.name}</span>
              </span>
              <button
                type="button"
                className={cn(stepBtn, "bg-primary text-on-primary shadow-1 hover:brightness-110")}
                disabled={qty >= maxOf(p.id)}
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
