import { Skeleton } from "@/components/ui/skeleton";

export function PanelSkeleton() {
  return (
    <div role="status" aria-label="Cargando" className="flex flex-col gap-4 p-4 md:p-8">
      <Skeleton className="h-8 w-1/3" />
      <Skeleton className="h-32 w-full" />
      <Skeleton className="h-32 w-full" />
    </div>
  );
}
