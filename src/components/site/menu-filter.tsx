"use client";

import { useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { cn } from "@/components/ui/cn";
import { INDICATOR_BASE, useSlidingIndicator } from "@/components/ui/use-sliding-indicator";

export interface MenuTab {
  id: string;
  name: string;
  panel: ReactNode;
}

const ALL = "todo";

/**
 * Filtro de categorías de la carta: botones con un indicador "de crema" que se desliza y
 * cambio de vista con la View Transitions API (fundido + subida corta). Sin JS se ve toda la carta.
 */
export function MenuFilter({ tabs }: { tabs: MenuTab[] }) {
  const [active, setActive] = useState(ALL);
  const { listRef, indRef } = useSlidingIndicator<HTMLUListElement>(active);
  const topRef = useRef<HTMLDivElement>(null);

  function select(id: string) {
    if (id === active) return;
    const apply = () => flushSync(() => setActive(id));
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduce && "startViewTransition" in document) document.startViewTransition(apply);
    else apply();
    // Si el usuario está muy abajo, vuelve al inicio de la carta (la vista se acorta).
    const top = topRef.current?.getBoundingClientRect().top ?? 0;
    if (top < 0) topRef.current?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
  }

  const all = [{ id: ALL, name: "Todo" }, ...tabs];
  return (
    <div ref={topRef}>
      <div className="sticky top-[5.9rem] z-30 -mx-4 mt-8 bg-surface/92 px-4 backdrop-blur-md md:top-[4.4rem]">
        <ul
          ref={listRef}
          role="group"
          aria-label="Filtrar la carta por categoría"
          className="relative flex gap-1 overflow-x-auto py-2 [scrollbar-width:none]"
        >
          {all.map((c) => (
            <li key={c.id} className="shrink-0">
              <button
                type="button"
                aria-pressed={active === c.id}
                data-active={active === c.id}
                onClick={() => select(c.id)}
                className={cn(
                  "press inline-flex min-h-11 items-center rounded-pill px-4 text-base font-semibold",
                  active === c.id ? "text-primary-text" : "text-muted hover:bg-surface-2 hover:text-ink",
                )}
              >
                {c.name}
              </button>
            </li>
          ))}
          <span
            ref={indRef}
            aria-hidden
            className="vp-indicator pointer-events-none absolute bottom-1 left-0 h-1 origin-left rounded-pill bg-brand-1 opacity-0"
            style={{ width: INDICATOR_BASE }}
          />
        </ul>
        <div aria-hidden className="h-px bg-line" />
      </div>
      <div style={{ viewTransitionName: "menu-panel" }}>
        {tabs.map((t) => (
          <div key={t.id} hidden={active !== ALL && active !== t.id}>
            {t.panel}
          </div>
        ))}
      </div>
    </div>
  );
}
