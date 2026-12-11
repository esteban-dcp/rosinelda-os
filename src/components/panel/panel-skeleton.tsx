import { EmptyArt } from "@/components/brand/empty-art";
import { Skeleton } from "@/components/ui/skeleton";

/** Esqueleto del contenido de una página del panel (brillo teñido de marca; quieto con movimiento reducido). */
export function PanelSkeleton() {
  return (
    <div role="status" aria-label="Cargando" className="flex flex-col gap-5">
      <Skeleton className="h-9 w-56 rounded-pill" />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28 w-full rounded-[1.4rem]" />
        ))}
      </div>
      <Skeleton className="h-64 w-full rounded-[1.4rem]" />
      <span className="sr-only">Cargando…</span>
    </div>
  );
}

/** Mientras se lee la sesión: la silueta del panel (barra lateral + contenido). */
export function ShellSkeleton() {
  return (
    <div role="status" aria-label="Cargando el panel" className="flex min-h-dvh flex-col md:flex-row">
      <div className="flex items-center gap-3 border-b border-line bg-surface-2 p-3 md:w-64 md:flex-col md:items-stretch md:border-b-0 md:border-r md:p-4">
        <div className="flex items-center gap-3">
          <Skeleton className="size-11 rounded-full" />
          <Skeleton className="h-5 w-28 rounded-pill" />
        </div>
        <div className="hidden flex-col gap-2 pt-6 md:flex">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-11 w-full rounded-[0.95rem]" />
          ))}
        </div>
      </div>
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-muted">
        <EmptyArt className="w-28 opacity-80" />
        <span>Abriendo el mostrador…</span>
      </div>
    </div>
  );
}
