import { Skeleton } from "@/components/ui/skeleton";

/** Esqueleto del ingreso: misma silueta (banda de marca + tarjeta del formulario). */
export default function Loading() {
  return (
    <main role="status" aria-label="Cargando el ingreso" className="grid min-h-dvh w-full lg:grid-cols-[1.1fr_1fr]">
      <div aria-hidden className="bg-primary max-lg:h-56" />
      <div className="flex items-center justify-center bg-surface px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <Skeleton className="mb-2 h-10 w-64 rounded-pill" />
          <Skeleton className="mb-6 h-5 w-48 rounded-pill" />
          <div className="flex flex-col gap-4 rounded-[1.75rem] border border-line bg-surface p-5 shadow-lift sm:p-6">
            <Skeleton className="h-5 w-20 rounded-pill" />
            <Skeleton className="h-12 w-full rounded-md" />
            <Skeleton className="h-5 w-28 rounded-pill" />
            <Skeleton className="h-12 w-full rounded-md" />
            <Skeleton className="h-14 w-full rounded-[0.95rem]" />
          </div>
        </div>
      </div>
      <span className="sr-only">Cargando…</span>
    </main>
  );
}
