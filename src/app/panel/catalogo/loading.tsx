import { Skeleton } from "@/components/ui/skeleton";

/** Esqueleto del catálogo mientras se leen los productos. */
export default function Loading() {
  return (
    <div role="status" aria-label="Cargando el catálogo" className="flex flex-col gap-4">
      <Skeleton className="h-8 w-1/4" />
      <div className="flex gap-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-11 w-24 rounded-pill" />
        ))}
      </div>
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="h-20 w-full rounded-lg" />
      ))}
      <span className="sr-only">Cargando…</span>
    </div>
  );
}
