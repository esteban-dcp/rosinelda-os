import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { logout } from "@/app/login/actions";
import { can } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/guards";
import { NAV_ITEMS } from "./nav-items";
import { PanelNav } from "./panel-nav";
import { ThemeToggle } from "./theme-toggle";

const ROLE_LABEL = { admin: "Administrador", cajero: "Cajero" } as const;

/** Estructura del panel; dinámica (lee la sesión), por eso se monta dentro de <Suspense>. */
export async function PanelShell({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const items = NAV_ITEMS.filter((i) => can(user.role, i.action)).map(({ href, label }) => ({ href, label }));
  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <aside className="flex flex-col gap-4 border-b border-line bg-surface p-3 md:w-64 md:shrink-0 md:border-b-0 md:border-r md:p-4">
        <div className="flex items-center justify-between gap-2 md:flex-col md:items-start">
          <p className="font-display text-xl font-bold">La Rosinelda</p>
          <p className="text-sm text-muted">
            <span className="font-semibold text-ink">{user.name}</span> · {ROLE_LABEL[user.role]}
          </p>
        </div>
        <PanelNav items={items} />
        <div className="mt-auto flex flex-wrap gap-2">
          <ThemeToggle />
          <form action={logout}>
            <Button type="submit" variant="secondary">
              Cerrar sesión
            </Button>
          </form>
        </div>
      </aside>
      <main id="contenido" tabIndex={-1} className="min-w-0 flex-1 p-4 pb-24 md:p-8 md:pb-8">
        {children}
      </main>
    </div>
  );
}
