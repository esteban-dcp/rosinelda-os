import Image from "next/image";

export interface BrandMarkProps {
  /** Alto en px del logo. */
  size?: number;
  /** 'full' = logo completo con nombre y lema; 'mark' = emblema (helado + "desde 1988") para ≤ 64 px. */
  variant?: "full" | "mark";
  className?: string;
  /** Texto alternativo; cadena vacía si hay un nombre visible al lado. */
  alt?: string;
}

// Proporciones de public/brand/logo.svg (2272×2364) y public/brand/emblem.svg (1002×1246).
const RATIO = { full: 2272 / 2364, mark: 1002 / 1246 } as const;

/**
 * VIBE-PACK: logo estático (SVG del Vibe Pack como <img>, se cachea una vez).
 * Para la versión animada usar LogoReveal. Para sustituir el logo: ver docs/design-system.md.
 */
export function BrandMark({ size = 96, variant = "full", className, alt = "La Rosinelda, heladería artesanal desde 1988" }: BrandMarkProps) {
  return (
    <Image
      src={variant === "full" ? "/brand/logo.svg" : "/brand/emblem.svg"}
      alt={alt}
      width={Math.round(size * RATIO[variant])}
      height={size}
      data-variant={variant}
      className={className}
    />
  );
}
