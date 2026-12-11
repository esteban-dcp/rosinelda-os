import { formatCents } from "@/components/ui/format";
import { cn } from "@/components/ui/cn";

/** Precio de carta: dólares grandes y centavos volados, en la serif de marca. */
export function Price({ cents, className }: { cents: number; className?: string }) {
  const text = formatCents(cents);
  const m = text.match(/^(\D*)(\d[\d.]*)(,\d+)?$/);
  if (!m) return <span className={cn("font-display font-semibold", className)}>{text}</span>;
  return (
    <span className={cn("price inline-flex items-start font-display font-semibold leading-none", className)} data-num>
      <span className="sr-only">{text}</span>
      <span aria-hidden className="mt-[0.12em] text-[0.6em]">{m[1]}</span>
      <span aria-hidden className="text-[1.15em] tracking-tight">{m[2]}</span>
      {m[3] && (
        <span aria-hidden className="mt-[0.06em] text-[0.62em]">
          {m[3]}
        </span>
      )}
    </span>
  );
}
