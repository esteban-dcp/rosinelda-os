import { Skeleton } from "@/components/ui/skeleton";

/** Esqueleto del detalle de factura; también es la frontera Suspense que exige cacheComponents. */
export default function Loading() {
  return (
    <div role="status" aria-label="Cargando la factura" className="flex flex-col gap-4">
      <Skeleton className="h-8 w-1/3" />
      <Skeleton className="h-40 w-full rounded-lg" />
      {Array.from({ length: 4 }, (_, i) => (
        <Skeleton key={i} className="h-10 w-full rounded-lg" />
      ))}
      <Skeleton className="h-24 w-1/2 self-end rounded-lg" />
      <span className="sr-only">Cargando…</span>
    </div>
  );
}
