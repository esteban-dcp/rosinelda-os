"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ViewTransition, type ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import {
  BookIcon,
  BoxIcon,
  ChartIcon,
  ClockIcon,
  ConeIcon,
  GearIcon,
  ReceiptIcon,
  TagIcon,
} from "@/components/ui/icons";
import { INDICATOR_BASE, useSlidingIndicator } from "@/components/ui/use-sliding-indicator";

interface Item {
  href: string;
  label: string;
}

const ICONS: Record<string, typeof ChartIcon> = {
  "/panel": ChartIcon,
  "/panel/pos": ConeIcon,
  "/panel/cocina": ClockIcon,
  "/panel/facturas": ReceiptIcon,
  "/panel/catalogo": BookIcon,
  "/panel/inventario": BoxIcon,
  "/panel/promociones": TagIcon,
  "/panel/ajustes": GearIcon,
};

/**
 * Barra lateral (escritorio) y barra inferior desplazable (celular). Objetivos >= 44 px.
 * El fondo del enlace activo es un único bloque que se desliza entre opciones (transform).
 */
export function PanelNav({ items }: { items: Item[] }) {
  const pathname = usePathname();
  const isActive = (href: string) => (href === "/panel" ? pathname === href : pathname.startsWith(href));
  const activeHref = items.find((i) => isActive(i.href))?.href ?? "";
  const { listRef: sideList, indRef: sideInd } = useSlidingIndicator<HTMLDivElement>(activeHref, "y");
  const { listRef: bottomList, indRef: bottomInd } = useSlidingIndicator<HTMLDivElement>(activeHref, "x");

  const link = (i: Item, extra: string, layout: "side" | "bottom") => {
    const Icon = ICONS[i.href] ?? ChartIcon;
    const on = isActive(i.href);
    return (
      <Link
        key={i.href}
        href={i.href}
        aria-current={on ? "page" : undefined}
        data-active={on}
        className={cn(
          "press relative z-10 flex items-center rounded-[0.95rem] font-semibold focus-visible:outline-3 focus-visible:outline-focus",
          on ? (layout === "side" ? "text-on-primary" : "text-primary-text") : "text-ink hover:bg-surface hover:text-primary-text",
          extra,
        )}
      >
        <Icon width={layout === "side" ? 22 : 20} height={layout === "side" ? 22 : 20} />
        {i.label}
      </Link>
    );
  };
  return (
    <>
      <nav aria-label="Principal" className="hidden md:block">
        <div ref={sideList} className="relative flex flex-col gap-1">
          <span
            ref={sideInd}
            aria-hidden
            className="vp-indicator pointer-events-none absolute inset-x-0 top-0 h-11 rounded-[0.95rem] bg-primary opacity-0 shadow-2"
          />
          {items.map((i) => link(i, "h-11 gap-3 px-3 text-base", "side"))}
        </div>
      </nav>
      <nav
        aria-label="Principal"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] backdrop-blur-md md:hidden"
      >
        <div ref={bottomList} className="relative flex gap-1 overflow-x-auto overscroll-x-contain p-1 pr-8 [mask-image:linear-gradient(to_right,#000_calc(100%-2rem),transparent)] [scrollbar-width:none]">
          <span
            ref={bottomInd}
            aria-hidden
            className="vp-indicator pointer-events-none absolute left-0 top-0 h-1 origin-left rounded-pill bg-brand-1 opacity-0"
            style={{ width: INDICATOR_BASE }}
          />
          {items.map((i) => link(i, "min-h-13 shrink-0 flex-col justify-center gap-0.5 whitespace-nowrap px-3 text-xs", "bottom"))}
        </div>
      </nav>
    </>
  );
}

/** Transición entre páginas del panel (View Transitions de React): la vieja se va rápido, la nueva sube. */
export function PageTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <ViewTransition key={pathname} enter="vt-page" exit="vt-page" default="none">
      {children}
    </ViewTransition>
  );
}
