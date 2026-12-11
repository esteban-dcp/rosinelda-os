import { cn } from "@/components/ui/cn";

/** Estado con icono y texto (no depende solo del color). */
export function StatusBadge({ status, className }: { status: "emitida" | "anulada"; className?: string }) {
  const voided = status === "anulada";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-sm font-semibold",
        voided ? "border-error bg-error-bg text-error" : "border-success bg-success-bg text-success",
        className,
      )}
    >
      <span aria-hidden>{voided ? "✕" : "✓"}</span>
      {voided ? "Anulada" : "Emitida"}
    </span>
  );
}
