"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BrandMark } from "@/components/brand/brand-mark";
import { Skeleton } from "@/components/ui/skeleton";
import { MoonIcon } from "@/components/ui/icons";
import { formatClock } from "../panel/cocina/kitchen-format";
import { announcement, diffTurns, FETCH_TIMEOUT_MS, FLASH_MS, parseTurns, POLL_MS, type Turn, type TurnsData } from "./turnos-core";

const THEME_KEY = "rs_theme";

// Animaciones solo sin prefers-reduced-motion; con él, el pedido recién listo se resalta con borde fijo.
const CSS = `
.turno[data-flash="1"] { border-color: var(--color-success); box-shadow: 0 0 0 6px color-mix(in srgb, var(--color-success) 35%, transparent); }
@media (prefers-reduced-motion: no-preference) {
  @keyframes turno-in { from { opacity: 0; transform: translateY(14px) scale(.92); } to { opacity: 1; transform: none; } }
  @keyframes turno-flash { 0%, 100% { filter: none; } 20%, 60% { filter: brightness(1.25) saturate(1.3); transform: scale(1.06); } 40%, 80% { filter: none; transform: scale(1); } }
  .turno { animation: turno-in 420ms cubic-bezier(.2,.8,.2,1) both; }
  .turno[data-flash="1"] { animation: turno-in 420ms cubic-bezier(.2,.8,.2,1) both, turno-flash 1.6s ease-in-out 2; }
}`;

function Column({ title, id, turns, tone, empty, flash }: { title: string; id: string; turns: Turn[]; tone: "prep" | "listo"; empty: string; flash: ReadonlySet<number> }) {
  return (
    <section
      aria-labelledby={id}
      className={`flex min-h-0 flex-col gap-4 rounded-[2rem] border-t-[10px] p-5 sm:p-8 ${
        tone === "listo" ? "border-t-brand-2 bg-success-bg" : "border-t-brand-3 bg-surface-2"
      }`}
    >
      <h2 id={id} className="flex items-baseline justify-between gap-4 font-display text-[clamp(1.75rem,3.6vw,3.5rem)] font-extrabold leading-none">
        {title}
        <span className="text-[0.7em] tabular-nums text-muted" aria-label={`${turns.length} pedidos`}>
          {turns.length}
        </span>
      </h2>
      {turns.length === 0 ? (
        <p className="rounded-[1.25rem] border-2 border-dashed border-line-strong p-6 text-center text-[clamp(1.1rem,1.8vw,1.75rem)] text-muted">{empty}</p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,9.5rem),1fr))] content-start gap-3 overflow-y-auto sm:gap-4">
          {turns.map((t) => (
            <li
              key={t.numero}
              data-turno={t.numero}
              data-flash={flash.has(t.numero) ? "1" : undefined}
              className="turno flex min-h-24 flex-col items-center justify-center rounded-[1.25rem] border-4 border-line-strong bg-surface px-3 py-3 text-ink shadow-1"
            >
              <span className="font-display text-[clamp(2.5rem,6vw,5.5rem)] font-extrabold leading-none tabular-nums">
                <span className="sr-only">Pedido </span>
                {t.etiqueta}
              </span>
              <span className="mt-1 text-[clamp(1rem,1.6vw,1.5rem)] tabular-nums text-muted">{formatClock(t.creado)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function SkeletonBoard() {
  return (
    <div role="status" aria-label="Cargando los turnos" className="grid flex-1 grid-cols-1 gap-5 md:grid-cols-2">
      {[0, 1].map((i) => (
        <div key={i} className="flex flex-col gap-4 rounded-[2rem] bg-surface-2 p-8">
          <Skeleton className="h-12 w-2/3" />
          <div className="grid grid-cols-2 gap-4">
            {[0, 1, 2, 3].map((j) => (
              <Skeleton key={j} className="h-28 rounded-[1.25rem]" />
            ))}
          </div>
        </div>
      ))}
      <span className="sr-only">Cargando…</span>
    </div>
  );
}

export function TurnosScreen() {
  const [data, setData] = useState<TurnsData | null>(null);
  const [connected, setConnected] = useState(true);
  const [flash, setFlash] = useState<ReadonlySet<number>>(new Set());
  const [announce, setAnnounce] = useState("");
  const prev = useRef<TurnsData | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const poll = useCallback(async (signal: AbortSignal) => {
    const ctl = new AbortController();
    const onAbort = () => ctl.abort();
    signal.addEventListener("abort", onAbort);
    const timeout = setTimeout(() => ctl.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch("/api/public/turnos", { cache: "no-store", signal: ctl.signal });
      if (!res.ok) throw new Error(String(res.status));
      const next = parseTurns(await res.json());
      if (!next) throw new Error("respuesta inválida");
      if (signal.aborted) return;
      const diff = diffTurns(prev.current, next);
      prev.current = next;
      setData(next);
      setConnected(true);
      const msg = announcement(diff);
      if (msg) setAnnounce(msg);
      if (diff.aListo.length) {
        const nums = diff.aListo.map((t) => t.numero);
        setFlash((f) => new Set([...f, ...nums]));
        timers.current.push(
          setTimeout(() => setFlash((f) => new Set([...f].filter((n) => !nums.includes(n)))), FLASH_MS),
        );
      }
    } catch {
      // Sin red, tiempo agotado o respuesta inválida: se conserva la lista actual y se avisa.
      if (!signal.aborted) setConnected(false);
    } finally {
      clearTimeout(timeout);
      signal.removeEventListener("abort", onAbort);
    }
  }, []);

  useEffect(() => {
    const life = new AbortController();
    const tick = () => {
      if (document.visibilityState === "visible") void poll(life.signal);
    };
    tick();
    const id = setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    const pending = timers.current;
    return () => {
      life.abort();
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
      pending.forEach(clearTimeout);
    };
  }, [poll]);

  // Tema: mismo mecanismo que el panel (data-theme en <html>, recordado en localStorage).
  useEffect(() => {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "light" || saved === "dark") document.documentElement.dataset.theme = saved;
  }, []);
  function toggleTheme() {
    const el = document.documentElement;
    const dark = el.dataset.theme ? el.dataset.theme === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
    el.dataset.theme = dark ? "light" : "dark";
    localStorage.setItem(THEME_KEY, el.dataset.theme);
  }

  return (
    <main className="flex min-h-dvh flex-col gap-5 bg-surface p-4 text-ink sm:p-8">
      <style>{CSS}</style>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <span className="grid size-20 place-items-center rounded-full bg-plate p-1 ring-4 ring-brand-3">
            <BrandMark size={72} alt="" className="h-full w-auto" />
          </span>
          <div>
            <h1 className="font-display text-[clamp(2rem,4vw,4rem)] font-extrabold leading-none">Turnos</h1>
            <p className="text-[clamp(1rem,1.6vw,1.5rem)] text-muted">La Rosinelda · tu pedido aparece aquí</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <p
            role="status"
            data-testid="turnos-conexion"
            data-connected={connected ? "1" : "0"}
            className={`inline-flex min-h-11 items-center gap-2 rounded-pill border-2 px-4 text-lg font-semibold ${
              connected ? "border-line-strong text-muted" : "border-error bg-error-bg text-error"
            }`}
          >
            <span aria-hidden className={`size-3 rounded-full ${connected ? "bg-success" : "bg-error"}`} />
            {connected ? (data ? `Actualizado ${formatClock(data.actualizado)}` : "Conectando…") : "Reconectando…"}
          </p>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Cambiar entre tema claro y oscuro"
            className="press inline-grid min-h-11 min-w-11 place-items-center rounded-pill border-2 border-line-strong bg-surface text-ink hover:bg-surface-2"
          >
            <MoonIcon width={22} height={22} />
          </button>
        </div>
      </header>

      <p role="status" aria-live="polite" className="sr-only" data-testid="turnos-aviso">
        {announce}
      </p>

      {data === null ? (
        <SkeletonBoard />
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-1 content-start gap-5 md:grid-cols-2">
          <Column id="col-prep" title="En preparación" tone="prep" turns={data.preparando} empty="Nada en preparación" flash={flash} />
          <Column id="col-listos" title="Listos" tone="listo" turns={data.listos} empty="Aún no hay pedidos listos" flash={flash} />
        </div>
      )}
    </main>
  );
}
