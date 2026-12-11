import { Skeleton } from "@/components/ui/skeleton";

/** Esqueleto de ajustes mientras se leen los datos. */
export default function Loading() {
  return (
    <div role="status" aria-label="Cargando los ajustes" className="flex flex-col gap-4">
      <Skeleton className="h-8 w-1/4" />
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-40 w-full rounded-lg" />
      ))}
      <span className="sr-only">Cargando…</span>
    </div>
  );
}
