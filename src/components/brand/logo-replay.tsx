"use client";

import { useRef, type ReactNode } from "react";

/** Ventana en ms durante la que se ignoran nuevos disparos (≈ duración total del armado). */
const BUSY_MS = 1100;

/**
 * Vuelve a armar el logo (LogoSvg) al pasar el cursor o tocarlo. Alterna data-play entre
 * "a" y "b": cambiar el nombre de la animación CSS la reinicia sin tocar el DOM del SVG.
 * Con prefers-reduced-motion no hace nada (y el CSS ya deja el logo estático).
 */
export function LogoReplay({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const busyUntil = useRef(0);

  function replay() {
    const svg = ref.current?.querySelector<SVGSVGElement>("svg.vp-logo");
    if (!svg || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const now = performance.now();
    // Respeta el primer armado al cargar y no reinicia a mitad de uno en curso.
    if (now < busyUntil.current || (svg.dataset.play === "load" && now < BUSY_MS + 400)) return;
    busyUntil.current = now + BUSY_MS;
    svg.dataset.play = svg.dataset.play === "a" ? "b" : "a";
  }

  return (
    <span ref={ref} onPointerEnter={replay} className={className}>
      {children}
    </span>
  );
}
