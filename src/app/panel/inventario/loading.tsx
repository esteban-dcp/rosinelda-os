import { Skeleton } from "@/components/ui/skeleton";

/** Esqueleto del inventario mientras se leen insumos y movimientos. */
export default function Loading() {
  return (
    <div role="status" aria-label="Cargando el inventario" className="flex flex-col gap-4">
      <Skeleton className="h-8 w-1/4" />
      <Skeleton className="h-16 w-full rounded-lg" />
      <div className="flex gap-2">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-11 w-28 rounded-pill" />
        ))}
      </div>
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="h-16 w-full rounded-lg" />
      ))}
      <span className="sr-only">Cargando…</span>
    </div>
  );
}
