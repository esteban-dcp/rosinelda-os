import { Skeleton } from "@/components/ui/skeleton";

/** Esqueleto del listado de facturas mientras se consultan las ventas. */
export default function Loading() {
  return (
    <div role="status" aria-label="Cargando las facturas" className="flex flex-col gap-4">
      <Skeleton className="h-8 w-1/4" />
      <Skeleton className="h-24 w-full rounded-lg" />
      {Array.from({ length: 7 }, (_, i) => (
        <Skeleton key={i} className="h-14 w-full rounded-lg" />
      ))}
      <span className="sr-only">Cargando…</span>
    </div>
  );
}
