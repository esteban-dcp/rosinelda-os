import type { CSSProperties } from "react";
import { EMBLEM_VIEWBOX, LOGO_PATHS, LOGO_VIEWBOX } from "./logo-paths";

export type LogoVariant = "full" | "emblem";

/**
 * VIBE-PACK: logo vectorial inline (trazos de logo-paths.ts, generados desde public/brand/logo.svg).
 * Inline solo donde se anima (LogoReveal); para el logo estático usar BrandMark (<img> cacheable).
 * Cada trazo lleva su grupo de aparición en --g, conservando el orden de pintado original.
 */
export function LogoSvg({
  variant = "full",
  title = "La Rosinelda, heladería · frutería · cafetería, desde 1988",
  play,
  className,
}: {
  variant?: LogoVariant;
  /** Nombre accesible; cadena vacía = decorativo. */
  title?: string;
  /** "load": se arma al cargar. Sin valor queda estático hasta que LogoReveal lo reproduzca. */
  play?: "load";
  className?: string;
}) {
  const emblem = variant === "emblem";
  const list = emblem ? LOGO_PATHS.filter((p) => p.e) : LOGO_PATHS;
  return (
    <svg
      viewBox={emblem ? EMBLEM_VIEWBOX : LOGO_VIEWBOX}
      className={["vp-logo", className].filter(Boolean).join(" ")}
      data-play={play}
      data-variant={variant}
      role={title ? "img" : undefined}
      aria-label={title || undefined}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      {list.map((p, i) => (
        <path key={i} d={p.d} style={{ fill: `var(--${p.tone})`, "--g": emblem ? Math.max(0, p.g - 1) : p.g } as CSSProperties} />
      ))}
    </svg>
  );
}
