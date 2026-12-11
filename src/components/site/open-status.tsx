"use client";

import { useMemo, useSyncExternalStore } from "react";
import { cn } from "@/components/ui/cn";
import { openState, parseHours } from "./hours";

// Reloj por minuto compartido; en el servidor no hay hora (no se muestra nada hasta hidratar).
function subscribe(cb: () => void) {
  const t = setInterval(cb, 30_000);
  return () => clearInterval(t);
}
const minuteNow = () => Math.floor(Date.now() / 60_000);
const noClock = () => null;

/** "Abierto ahora · cierra a las 19:00" calculado en hora de Guayaquil; nada si el horario no se entiende. */
export function OpenStatus({ hours, className }: { hours: string; className?: string }) {
  const rules = useMemo(() => parseHours(hours), [hours]);
  const minute = useSyncExternalStore(subscribe, minuteNow, noClock);
  if (!rules || minute === null) return null;
  const s = openState(rules, minute * 60_000);
  const detail = s.open
    ? `cierra a las ${s.at}`
    : s.at
      ? `abre ${s.day ? `${s.day} ` : "hoy "}a las ${s.at}`
      : null;
  return (
    <p
      className={cn(
        "vp-rise inline-flex min-h-9 items-center gap-2 rounded-pill px-3.5 py-1 text-sm font-semibold",
        s.open ? "bg-success-bg text-success" : "bg-surface-2 text-ink",
        className,
      )}
    >
      <span aria-hidden className={cn("size-2.5 rounded-full", s.open ? "bg-success" : "bg-line-strong")} />
      <span>
        {s.open ? "Abierto ahora" : "Cerrado ahora"}
        {detail && <span className="font-normal"> · {detail}</span>}
      </span>
    </p>
  );
}
