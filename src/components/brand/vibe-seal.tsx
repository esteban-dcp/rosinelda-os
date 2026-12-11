import { useId } from "react";
import { cn } from "@/components/ui/cn";
import { BrandMark } from "./brand-mark";

/**
 * VIBE-PACK: micro-animación de marca. Sello circular con texto en trazo alrededor del logo
 * que gira lento con el desplazamiento de la página (CSS scroll-driven, .sd-spin en
 * src/styles/motion.css) y da media vuelta extra al pasar el cursor.
 * Sin soporte de scroll-timeline o con prefers-reduced-motion queda quieto.
 *
 * Para sustituirla: reemplazar este componente manteniendo sus props, o cambiar
 * el texto/colores aquí y la animación en motion.css (.sd-spin / .vp-seal).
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
  /** brand: anillo magenta; cream: sobre fondos oscuros/marca. */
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
      <BrandMark size={Math.round(size * 0.56)} variant="mark" className="absolute left-1/2 top-1/2 size-[56%] -translate-x-1/2 -translate-y-1/2 rounded-full" />
    </div>
  );
}
