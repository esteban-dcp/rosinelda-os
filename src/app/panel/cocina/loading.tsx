import { Skeleton } from "@/components/ui/skeleton";

/** Esqueleto de la pantalla de cocina mientras se leen los pedidos. */
export default function Loading() {
  return (
    <div role="status" aria-label="Cargando los pedidos de cocina" className="flex flex-col gap-4">
      <Skeleton className="h-8 w-40" />
      <div className="grid gap-4 xl:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-72 w-full rounded-[1.5rem]" />
        ))}
      </div>
      <span className="sr-only">Cargando…</span>
    </div>
  );
}
