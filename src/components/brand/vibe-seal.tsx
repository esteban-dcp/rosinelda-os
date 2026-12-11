import { useId } from "react";
import { cn } from "@/components/ui/cn";
import { BrandMark } from "./brand-mark";

/**
 * Sello decorativo "desde 1988" (no es la micro-animación del Vibe Pack, que es LogoReveal).
 * Anillo con texto en trazo alrededor del emblema del logo; gira lento con el desplazamiento
 * (CSS scroll-driven, .sd-spin en src/styles/motion.css) y da media vuelta extra al pasar el cursor.
 * Sin soporte de scroll-timeline o con prefers-reduced-motion queda quieto.
 */
export function VibeSeal({
  size = 160,
  text = "Helado de paila · Desde 1988 · Ibarra · ",
  className,
  tone = "brand",
  spin = 300,
}: {
  size?: number;
  text?: string;
  className?: string;
  /** brand: anillo rojo; cream: anillo crema para fondos café o rojos. */
  tone?: "brand" | "cream";
  /** Grados que gira a lo largo de todo el scroll de la página. */
  spin?: number;
}) {
  const id = useId().replace(/:/g, "");
  return (
    <div
      aria-hidden
      className={cn("vp-seal relative size-(--seal) shrink-0 select-none", className)}
      style={{ ["--seal" as string]: `${size}px` }}
    >
      <div className="sd-spin size-full" style={{ ["--spin" as string]: `${spin}deg` }}>
        <svg viewBox="0 0 200 200" className="vp-seal-ring size-full">
          <defs>
            <path id={`seal-${id}`} d="M100,100 m-78,0 a78,78 0 1,1 156,0 a78,78 0 1,1 -156,0" />
          </defs>
          <circle cx="100" cy="100" r="98" style={{ fill: tone === "brand" ? "var(--primary-strong)" : "var(--on-cocoa)" }} />
          <circle
            cx="100"
            cy="100"
            r="64"
            fill="none"
            strokeDasharray="2 6"
            strokeWidth="2"
            strokeLinecap="round"
            style={{ stroke: tone === "brand" ? "var(--on-primary)" : "var(--primary-strong)" }}
          />
          <text
            className="font-display"
            style={{
              fill: tone === "brand" ? "var(--on-primary)" : "var(--primary-strong)",
              fontSize: 17,
              fontWeight: 700,
              letterSpacing: "0.18em",
              textTransform: "uppercase",
            }}
          >
            <textPath href={`#seal-${id}`} textLength="486" lengthAdjust="spacing">
              {text}
            </textPath>
          </text>
        </svg>
      </div>
      <div className="absolute left-1/2 top-1/2 grid size-[58%] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-plate">
        <BrandMark size={Math.round(size * 0.4)} variant="mark" alt="" className="h-[70%] w-auto" />
      </div>
    </div>
  );
}
