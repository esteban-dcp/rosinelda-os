"use client";

import { useLayoutEffect, useRef } from "react";

/** Ancho/alto base del indicador en px: se escala con transform hasta medir lo del elemento activo. */
export const INDICATOR_BASE = 100;

/**
 * Indicador deslizante para chips/pestañas/navegación: mide el elemento con data-active="true"
 * dentro de `listRef` y mueve `indRef` solo con transform (translate + scale), así la animación
 * es interrumpible y no provoca relayout. La transición vive en CSS (.vp-indicator).
 *
 * axis "x": barra horizontal (translateX + scaleX). axis "y": bloque de alto fijo (solo translateY).
 */
export function useSlidingIndicator<L extends HTMLElement = HTMLElement, I extends HTMLElement = HTMLSpanElement>(
  activeKey: string,
  axis: "x" | "y" = "x",
) {
  const listRef = useRef<L | null>(null);
  const indRef = useRef<I | null>(null);

  useLayoutEffect(() => {
    const list = listRef.current;
    const ind = indRef.current;
    if (!list || !ind) return;
    let first = !ind.dataset.placed;
    const place = () => {
      const el = list.querySelector<HTMLElement>('[data-active="true"]');
      if (!el) {
        ind.style.opacity = "0";
        return;
      }
      // La primera colocación no se anima (evita que el indicador "vuele" desde 0 al cargar).
      if (first) ind.style.transition = "none";
      ind.style.transform =
        axis === "x"
          ? `translateX(${el.offsetLeft}px) scaleX(${el.offsetWidth / INDICATOR_BASE})`
          : `translateY(${el.offsetTop}px)`;
      ind.style.opacity = "1";
      if (first) {
        void ind.offsetWidth;
        ind.style.transition = "";
        ind.dataset.placed = "1";
        first = false;
      }
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(list);
    return () => ro.disconnect();
  }, [activeKey, axis]);

  return { listRef, indRef };
}
