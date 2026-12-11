"use client";

import { AnimatedNumber } from "@/components/ui/animated-number";
import { formatCents } from "@/components/ui/format";

const fmtInt = (n: number) => String(n);

/** Cifra del resumen que cuenta desde 0 al aparecer (estática con movimiento reducido). */
export function CountUp({ value, kind = "int" }: { value: number; kind?: "int" | "cents" }) {
  return <AnimatedNumber value={value} from={0} duration={450} format={kind === "cents" ? formatCents : fmtInt} />;
}
