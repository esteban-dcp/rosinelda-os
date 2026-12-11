import { Skeleton } from "@/components/ui/skeleton";

/** Esqueleto de promociones mientras se leen los datos. */
export default function Loading() {
  return (
    <div role="status" aria-label="Cargando las promociones" className="flex flex-col gap-4">
      <Skeleton className="h-8 w-1/4" />
      <div className="flex gap-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-11 w-24 rounded-pill" />
        ))}
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-48 w-full rounded-lg" />
        ))}
      </div>
      <span className="sr-only">Cargando…</span>
    </div>
  );
}
