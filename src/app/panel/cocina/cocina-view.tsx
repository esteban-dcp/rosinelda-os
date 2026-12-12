"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { cn } from "@/components/ui/cn";
import { EmptyState } from "@/components/ui/feedback";
import type { KitchenBoard, KitchenOrder } from "@/lib/services/kitchen";
import { advanceOrderAction } from "./actions";
import { createAudioContext, parseSoundPref, playChime, SOUND_EVENT, SOUND_KEY } from "./cocina-sound";
import { ADVANCE, formatUpdatedAgo, newIds, REFRESH_MS } from "./kitchen-format";
import { OrderCard } from "./order-card";

type ColumnId = "prep" | "listos" | "entregados";

const COLUMNS: { id: ColumnId; title: string; tab: string; empty: string; edge: string }[] = [
  { id: "prep", title: "En preparación", tab: "Preparando", empty: "Nada en preparación.", edge: "border-t-brand-3" },
  { id: "listos", title: "Listos", tab: "Listos", empty: "Nada listo para entregar.", edge: "border-t-brand-2" },
  { id: "entregados", title: "Entregados recientes", tab: "Entregados", empty: "Sin entregas en los últimos 30 min.", edge: "border-t-line-strong" },
];

// Preferencia del aviso sonoro (localStorage), leída sin desajuste de hidratación (servidor: apagado).
function subscribeSound(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(SOUND_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(SOUND_EVENT, cb);
  };
}
const readSound = () => parseSoundPref(localStorage.getItem(SOUND_KEY));

export function CocinaView({ board, canUpdate }: { board: KitchenBoard; canUpdate: boolean }) {
  const router = useRouter();
  const [tab, setTab] = useState<ColumnId>("prep");
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [announce, setAnnounce] = useState("");
  const inflight = useRef(new Set<string>());
  const known = useRef<Set<string> | null>(null);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const soundOn = useSyncExternalStore(subscribeSound, readSound, () => false);
  const soundRef = useRef(false);
  const audio = useRef<AudioContext | null>(null);

  const lists: Record<ColumnId, KitchenOrder[]> = {
    prep: board.enPreparacion,
    listos: board.listas,
    entregados: board.entregadas,
  };

  // Refresco automático: se pausa con la pestaña oculta y se pone al día al volver. Antes de refrescar se
  // comprueba que el servidor responda (/api/health, solo lectura): si no, se avisa sin tocar el tablero.
  useEffect(() => {
    const refresh = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/health", { cache: "no-store", signal: AbortSignal.timeout(4000) });
        if (!res.ok) throw new Error(String(res.status));
        setRefreshFailed(false);
        router.refresh();
      } catch {
        setRefreshFailed(true);
      }
    };
    const id = setInterval(() => void refresh(), REFRESH_MS);
    const onVisible = () => void refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router]);

  // Tras recargar con el sonido ya activado no hay gesto previo: el primer toque crea/reanuda el audio.
  useEffect(() => {
    soundRef.current = soundOn;
    if (!soundOn) return;
    const unlock = () => {
      audio.current ??= createAudioContext();
      void audio.current?.resume().catch(() => undefined);
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, [soundOn]);

  function toggleSound() {
    const next = !soundOn;
    localStorage.setItem(SOUND_KEY, next ? "1" : "0");
    window.dispatchEvent(new Event(SOUND_EVENT));
    if (next) {
      audio.current ??= createAudioContext(); // dentro del clic: permitido por la política de autoplay
      if (audio.current) playChime(audio.current); // vista previa del tono
    }
  }

  // "Actualizado hace N s": se reinicia con cada tablero nuevo y avanza cada segundo.
  useEffect(() => {
    const t0 = Date.now();
    const reset = setTimeout(() => setElapsed(0), 0);
    const id = setInterval(() => setElapsed(Date.now() - t0), 1000);
    return () => {
      clearTimeout(reset);
      clearInterval(id);
    };
  }, [board]);

  // Aviso discreto (lector de pantalla) de pedidos nuevos; la primera carga no anuncia nada.
  useEffect(() => {
    const ids = board.enPreparacion.map((o) => o.saleId);
    const prev = known.current;
    known.current = new Set(ids);
    if (!prev) return;
    const fresh = board.enPreparacion.filter((o) => newIds(prev, ids).includes(o.saleId));
    if (!fresh.length) return;
    if (soundRef.current && audio.current) playChime(audio.current);
    const t = setTimeout(
      () => setAnnounce(fresh.length === 1 ? `Nuevo pedido ${fresh[0].shortLabel}` : `${fresh.length} pedidos nuevos`),
      0,
    );
    return () => clearTimeout(t);
  }, [board]);

  async function advance(order: KitchenOrder) {
    const step = ADVANCE[order.status];
    if (!step || inflight.current.has(order.saleId)) return; // sin doble envío
    inflight.current.add(order.saleId);
    setBusy(new Set(inflight.current));
    setError(null);
    try {
      const r = await advanceOrderAction({ saleId: order.saleId, to: step.to });
      if (!r.ok) {
        setError(r.message);
        router.refresh();
      }
    } catch {
      setError("No se pudo actualizar el pedido. Revise la conexión e intente de nuevo.");
    } finally {
      inflight.current.delete(order.saleId);
      setBusy(new Set(inflight.current));
    }
  }

  const allEmpty = COLUMNS.every((c) => lists[c.id].length === 0);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div>
          <h1 className="text-2xl font-bold">Cocina</h1>
          <p className="text-sm text-muted">Pedidos cobrados, del más antiguo al más nuevo.</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="text-sm text-muted" data-testid="updated-ago">
            {formatUpdatedAgo(elapsed)}
          </p>
          <button
            type="button"
            role="switch"
            aria-checked={soundOn}
            onClick={toggleSound}
            className="press inline-flex min-h-11 items-center gap-2 rounded-pill border border-line-strong bg-surface px-4 text-base font-semibold text-ink hover:bg-surface-2 focus-visible:outline-3 focus-visible:outline-focus"
          >
            Aviso sonoro: {soundOn ? "activado" : "apagado"}
          </button>
          <a
            href="/turnos"
            target="_blank"
            rel="noopener"
            className="press inline-flex min-h-11 items-center rounded-pill border border-line-strong bg-surface px-4 text-base font-semibold text-ink underline hover:bg-surface-2 focus-visible:outline-3 focus-visible:outline-focus"
          >
            Abrir pantalla de turnos<span className="sr-only"> (se abre en una pestaña nueva)</span>
          </a>
        </div>
      </div>

      <p role="status" aria-live="polite" className="sr-only">
        {announce}
      </p>
      {refreshFailed && (
        <p
          role="status"
          data-testid="refresh-error"
          className="mb-4 rounded-md border border-line-strong bg-error-bg p-3 text-base font-semibold text-error"
        >
          No se pudo actualizar, reintentando… El tablero muestra la última información recibida.
        </p>
      )}
      {error && (
        <p role="alert" className="mb-4 rounded-md border border-line-strong bg-error-bg p-3 text-base font-semibold text-error">
          {error}
        </p>
      )}

      {allEmpty ? (
        <EmptyState title="Sin pedidos en cocina" description="Cuando se cobre un pedido aparecerá aquí al instante." />
      ) : (
        <>
          <div role="group" aria-label="Columnas del tablero" className="mb-4 grid grid-cols-3 gap-2 xl:hidden">
            {COLUMNS.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={tab === c.id}
                aria-label={`${c.title}, ${lists[c.id].length} pedidos`}
                onClick={() => setTab(c.id)}
                className={cn(
                  "press flex min-h-14 flex-col items-center justify-center rounded-[1rem] border px-2 text-base font-semibold leading-tight focus-visible:outline-3 focus-visible:outline-focus",
                  tab === c.id ? "border-primary bg-primary text-on-primary" : "border-line-strong bg-surface text-ink",
                )}
              >
                {c.tab}
                <span aria-hidden className="text-lg font-bold tabular-nums">{lists[c.id].length}</span>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-3">
            {COLUMNS.map((c) => (
              <section
                key={c.id}
                aria-labelledby={`col-${c.id}`}
                className={cn(
                  "min-w-0 flex-col gap-3 rounded-[1.5rem] border-t-8 bg-surface-2 p-3 xl:flex",
                  c.edge,
                  tab === c.id ? "flex" : "hidden",
                )}
              >
                <h2 id={`col-${c.id}`} className="flex items-center justify-between px-1 text-xl font-bold">
                  {c.title}
                  <span className="rounded-pill bg-surface px-3 py-0.5 text-base font-bold tabular-nums" aria-label={`${lists[c.id].length} pedidos`}>
                    {lists[c.id].length}
                  </span>
                </h2>
                {lists[c.id].length === 0 ? (
                  <p className="rounded-md border border-dashed border-line-strong p-4 text-center text-base text-muted">{c.empty}</p>
                ) : (
                  <ul className="flex flex-col gap-3">
                    {lists[c.id].map((o) => (
                      <OrderCard key={o.saleId} order={o} canUpdate={canUpdate} busy={busy.has(o.saleId)} onAdvance={advance} />
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>
        </>
      )}
    </>
  );
}
