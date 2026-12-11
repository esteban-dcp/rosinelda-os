import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-12" role="status" aria-label="Cargando">
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-14 w-full max-w-2xl" />
      <Skeleton className="h-64 w-full rounded-lg" />
      <span className="sr-only">Cargando…</span>
    </div>
  );
}
