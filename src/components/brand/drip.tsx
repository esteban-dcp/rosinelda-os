import { cn } from "@/components/ui/cn";

/**
 * Bordes de sección del branding: chorreado (crema o chocolate que gotea) y ola de crema.
 * Se recortan (no se estiran) en pantallas angostas para que las gotas conserven su forma.
 * Con soporte de scroll-timeline las gotas "caen" al entrar en pantalla (.sd-drip en motion.css).
 */

// Gotas: [x, ancho, largo] en un lienzo de 1440 px.
const DRIPS: [number, number, number][] = [
  [70, 26, 34], [190, 18, 20], [300, 30, 52], [430, 20, 26], [560, 24, 40], [650, 16, 18],
  [760, 30, 58], [880, 20, 24], [1000, 26, 44], [1110, 16, 20], [1220, 30, 50], [1350, 22, 30],
];
const BASE = 14;
const H = 76;

function dripPath(x: number, w: number, l: number) {
  const r = w / 2;
  const y0 = BASE - 2;
  const tip = BASE + l;
  // Hombro suave al salir de la banda, cuerpo recto y punta redonda.
  return `M ${x - r - 8} ${y0} Q ${x - r} ${y0} ${x - r} ${y0 + 8} L ${x - r} ${tip - r} A ${r} ${r} 0 0 0 ${x + r} ${tip - r} L ${x + r} ${y0 + 8} Q ${x + r} ${y0} ${x + r + 8} ${y0} Z`;
}

export function DripEdge({
  color = "var(--cocoa)",
  className,
  flip = false,
  animate = true,
}: {
  /** Color del chorreado (token CSS). */
  color?: string;
  className?: string;
  /** Gotea hacia arriba (para el borde superior de una banda). */
  flip?: boolean;
  animate?: boolean;
}) {
  return (
    <svg
      aria-hidden
      focusable="false"
      viewBox={`0 0 1440 ${H}`}
      preserveAspectRatio="xMidYMin slice"
      className={cn("pointer-events-none block h-12 w-full sm:h-[4.75rem]", flip && "-scale-y-100", className)}
      style={{ fill: color }}
    >
      <path d={`M0 0 H1440 V${BASE} C1300 ${BASE + 4} 1180 ${BASE - 3} 1040 ${BASE + 2} S 760 ${BASE - 2} 620 ${BASE + 3} S 260 ${BASE - 3} 0 ${BASE + 2} Z`} />
      {DRIPS.map(([x, w, l], i) => (
        <path key={x} d={dripPath(x, w, l)} className={animate ? "sd-drip" : undefined} style={{ ["--d" as string]: i }} />
      ))}
    </svg>
  );
}

/** Borde ondulado de crema: une dos superficies sin línea dura. */
export function WaveEdge({ color = "var(--surface)", className, flip = false }: { color?: string; className?: string; flip?: boolean }) {
  return (
    <svg
      aria-hidden
      focusable="false"
      viewBox="0 0 1440 48"
      preserveAspectRatio="none"
      className={cn("pointer-events-none block h-6 w-full sm:h-10", flip && "-scale-y-100", className)}
      style={{ fill: color }}
    >
      <path d="M0 48 V22 C80 6 160 6 240 20 S400 38 480 24 S640 2 720 18 S880 40 960 26 S1120 4 1200 18 S1360 36 1440 22 V48 Z" />
    </svg>
  );
}
