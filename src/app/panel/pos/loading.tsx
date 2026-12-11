import { Skeleton } from "@/components/ui/skeleton";

/** Esqueleto del punto de venta mientras carga el catálogo. */
export default function Loading() {
  return (
    <div role="status" aria-label="Cargando el punto de venta" className="flex flex-col gap-4 lg:flex-row">
      <div className="flex flex-1 flex-col gap-3">
        <Skeleton className="h-8 w-1/3" />
        <div className="flex gap-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-11 w-24 rounded-pill" />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-44 w-full rounded-lg" />
          ))}
        </div>
      </div>
      <Skeleton className="hidden h-96 w-96 rounded-lg lg:block" />
      <span className="sr-only">Cargando…</span>
    </div>
  );
}
