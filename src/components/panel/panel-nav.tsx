"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/components/ui/cn";

interface Item {
  href: string;
  label: string;
}

/** Barra lateral (escritorio) y barra inferior desplazable (celular). Objetivos >= 44 px. */
export function PanelNav({ items }: { items: Item[] }) {
  const pathname = usePathname();
  const active = (href: string) => (href === "/panel" ? pathname === href : pathname.startsWith(href));
  const link = (i: Item, extra: string) => (
    <Link
      key={i.href}
      href={i.href}
      aria-current={active(i.href) ? "page" : undefined}
      className={cn(
        "flex min-h-11 items-center justify-center rounded-md px-3 text-base font-semibold transition focus-visible:outline-3 focus-visible:outline-focus",
        active(i.href) ? "bg-primary text-on-primary" : "text-ink hover:bg-surface-2",
        extra,
      )}
    >
      {i.label}
    </Link>
  );
  return (
    <>
      <nav aria-label="Principal" className="hidden flex-col gap-1 md:flex">
        {items.map((i) => link(i, "justify-start"))}
      </nav>
      <nav
        aria-label="Principal"
        className="fixed inset-x-0 bottom-0 z-20 flex gap-1 overflow-x-auto border-t border-line bg-surface p-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] md:hidden"
      >
        {items.map((i) => link(i, "min-h-12 shrink-0 whitespace-nowrap text-sm"))}
      </nav>
    </>
  );
}
