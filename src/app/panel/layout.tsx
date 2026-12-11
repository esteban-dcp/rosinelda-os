import { Suspense } from "react";
import { PanelShell } from "@/components/panel/panel-shell";
import { PanelSkeleton } from "@/components/panel/panel-skeleton";

export default function PanelLayout({ children }: LayoutProps<"/panel">) {
  return (
    <>
      <a
        href="#contenido"
        className="sr-only z-50 rounded-md bg-primary px-4 py-3 font-semibold text-on-primary focus:not-sr-only focus:fixed focus:left-2 focus:top-2"
      >
        Saltar al contenido
      </a>
      <Suspense fallback={<PanelSkeleton />}>
        <PanelShell>{children}</PanelShell>
      </Suspense>
    </>
  );
}
