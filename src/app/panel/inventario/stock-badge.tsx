import { cn } from "@/components/ui/cn";
import type { SupplyStatus } from "@/lib/services/inventory";
import { STATUS_ICON, STATUS_LABEL } from "./format";

const TONE: Record<SupplyStatus, string> = {
  ok: "border-success bg-success-bg text-success",
  bajo: "border-warning bg-warning-bg text-warning",
  agotado: "border-error bg-error-bg text-error",
};

/** Estado de stock con icono y texto (no depende solo del color). */
export function StockBadge({ status, className }: { status: SupplyStatus; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-sm font-semibold", TONE[status], className)}>
      <span aria-hidden>{STATUS_ICON[status]}</span>
      {STATUS_LABEL[status]}
    </span>
  );
}
