import { Skeleton } from "@/components/ui/skeleton";

/** Esqueleto del punto de venta mientras carga el catálogo (misma silueta que la vista real). */
export default function Loading() {
  return (
    <div role="status" aria-label="Cargando el punto de venta" className="flex flex-col gap-4 lg:flex-row">
      <div className="flex flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Skeleton className="h-9 w-56 rounded-pill" />
          <Skeleton className="h-12 w-full rounded-pill sm:w-80" />
        </div>
        <div className="flex gap-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-12 w-28 rounded-pill" />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-52 w-full rounded-[1.4rem]" />
          ))}
        </div>
      </div>
      <Skeleton className="hidden h-[32rem] w-96 rounded-[1.75rem] lg:block" />
      <span className="sr-only">Cargando…</span>
    </div>
  );
}
