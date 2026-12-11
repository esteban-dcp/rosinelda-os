import type { ReactNode } from "react";
import { BrandMark } from "@/components/brand/brand-mark";
import { Button } from "@/components/ui/button";
import { LogoutIcon } from "@/components/ui/icons";
import { logout } from "@/app/login/actions";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/guards";
import { NAV_ITEMS } from "./nav-items";
import { PageTransition, PanelNav } from "./panel-nav";
import { ThemeToggle } from "./theme-toggle";
import { ConnectionBanner } from "@/components/pwa/connection-banner";
import { InstallAppButton } from "@/components/pwa/install-app-button";

const ROLE_LABEL = { admin: "Administrador", cajero: "Cajero" } as const;

/** Estructura del panel; dinámica (lee la sesión), por eso se monta dentro de <Suspense>. */
export async function PanelShell({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const items = NAV_ITEMS.filter((i) => can(user.role, i.action)).map(({ href, label }) => ({ href, label }));
  const initial = user.name.trim().charAt(0).toUpperCase() || "R";
  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <aside className="relative flex items-center gap-3 border-b border-line bg-surface-2 py-2 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[max(0.5rem,env(safe-area-inset-top))] md:sticky md:top-0 md:h-dvh md:w-64 md:shrink-0 md:flex-col md:items-stretch md:gap-5 md:border-b-0 md:border-r md:p-4 md:pl-[max(1rem,env(safe-area-inset-left))]">
        <div className="flex min-w-0 flex-1 items-center gap-3 md:flex-none">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-plate shadow-2 ring-2 ring-brand-3 md:size-16">
            <BrandMark size={44} variant="mark" alt="La Rosinelda" className="h-8 w-auto md:h-12" />
          </span>
          <div className="min-w-0 leading-none">
            <p className="font-display text-lg font-extrabold tracking-tight text-ink">Mostrador</p>
            <p className="mt-1 text-xs font-bold uppercase tracking-[0.18em] text-muted">Panel interno</p>
          </div>
        </div>
        <div className="hidden items-center gap-3 rounded-[1.1rem] bg-surface p-2.5 shadow-1 md:flex">
          <span aria-hidden className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-accent font-display text-lg font-bold text-on-accent">
            {initial}
          </span>
          <p className="min-w-0 text-sm leading-tight">
            <span className="block truncate font-semibold text-ink">{user.name}</span>
            <span className="text-muted">{ROLE_LABEL[user.role]}</span>
          </p>
        </div>
        <PanelNav items={items} />
        <div className="flex shrink-0 items-center gap-1 md:mt-auto md:flex-wrap md:gap-2">
          <ThemeToggle />
          <InstallAppButton labelClassName="max-md:sr-only" hintClassName="right-0 top-full mt-2 md:left-0 md:right-auto md:top-auto md:bottom-full md:mb-2 md:mt-0" />
          <form action={logout}>
            <Button type="submit" variant="secondary" className="px-3" icon={<LogoutIcon />} aria-label="Cerrar sesión">
              <span className="max-md:sr-only">Cerrar sesión</span>
            </Button>
          </form>
        </div>
      </aside>
      <main id="contenido" tabIndex={-1} className="min-w-0 flex-1 p-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pr-[max(1rem,env(safe-area-inset-right))] outline-none md:p-8 md:pb-[max(2rem,env(safe-area-inset-bottom))] md:pr-[max(2rem,env(safe-area-inset-right))]">
        <ConnectionBanner />
        <PageTransition>{children}</PageTransition>
      </main>
    </div>
  );
}
