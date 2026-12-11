"use client";

import { useLayoutEffect, useRef } from "react";
import { cn } from "./cn";

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Cifra que "cuenta" hasta su nuevo valor (≈320 ms, salida exponencial) con columnas fijas
 * (tabular-nums), para que el total no baile. Escribe en el DOM con requestAnimationFrame
 * (sin re-render por fotograma) y es interrumpible: si el valor cambia a mitad, parte de lo
 * que se ve. Los lectores de pantalla reciben solo el valor final.
 * Adaptado de la idea de NumberTicker (Magic UI, MIT), reescrito sin dependencias.
 */
export function AnimatedNumber({
  value,
  format,
  className,
  duration = 320,
  from,
}: {
  value: number;
  format: (n: number) => string;
  className?: string;
  duration?: number;
  /** Valor de partida al montarse (p. ej. 0 para que la cifra "cuente" al aparecer). */
  from?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(from ?? value);
  const fmt = useRef(format);
  useLayoutEffect(() => {
    fmt.current = format;
  });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.dataset.live = "1";
    const start0 = shown.current;
    if (start0 === value || reduced()) {
      shown.current = value;
      el.textContent = fmt.current(value);
      return;
    }
    el.textContent = fmt.current(Math.round(start0));
    const start = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / duration);
      const eased = 1 - Math.pow(1 - k, 4);
      const v = start0 + (value - start0) * eased;
      shown.current = v;
      el.textContent = fmt.current(Math.round(v));
      if (k < 1) raf = requestAnimationFrame(tick);
      else shown.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);

  return (
    <span className={cn("tabular-nums", className)}>
      {/* .vp-count: con JS se oculta hasta hidratar para no mostrar la cifra final y luego el 0 */}
      <span ref={ref} aria-hidden className={from !== undefined ? "vp-count" : undefined}>
        {format(value)}
      </span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}
