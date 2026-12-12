import { Skeleton } from "@/components/ui/skeleton";

/** Esqueleto de la verificación; también es la frontera Suspense que exige cacheComponents. */
export default function Loading() {
  return (
    <div role="status" aria-label="Verificando el comprobante" className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center gap-5 px-4 py-8">
      <Skeleton className="size-24 rounded-full" />
      <Skeleton className="h-10 w-56" />
      <Skeleton className="h-40 w-full rounded-lg" />
      <Skeleton className="h-36 w-full rounded-lg" />
      <span className="sr-only">Verificando…</span>
    </div>
  );
}
