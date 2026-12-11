import Image from "next/image";
import type { CSSProperties } from "react";
import { cn } from "@/components/ui/cn";

/** Recortes de fruta del branding (public/brand, WebP optimizados). Decorativos. */
const FRUITS = {
  fresa: { src: "/brand/fruta-fresa.webp", w: 232, h: 288 },
  frambuesa: { src: "/brand/fruta-frambuesa.webp", w: 264, h: 320 },
  cereza: { src: "/brand/fruta-cereza.webp", w: 167, h: 320 },
  kiwi: { src: "/brand/fruta-kiwi.webp", w: 280, h: 280 },
  naranja: { src: "/brand/fruta-naranja-desenfocada.webp", w: 274, h: 320 },
} as const;

export type FruitName = keyof typeof FRUITS;

/**
 * Fruta flotante con parallax ligero al hacer scroll (.sd-parallax, CSS scroll-driven).
 * `depth` en px: cuánto se desplaza; negativo = va en sentido contrario.
 */
export function Fruit({
  name,
  width,
  className,
  depth = 40,
  rotate = 0,
}: {
  name: FruitName;
  width: number;
  className?: string;
  depth?: number;
  rotate?: number;
}) {
  const f = FRUITS[name];
  return (
    <div
      aria-hidden
      className={cn("pointer-events-none absolute select-none", className)}
      style={{ width, rotate: `${rotate}deg` }}
    >
      <div
        className="sd-parallax"
        style={{ ["--depth" as string]: `${depth}px`, ["--rot-from" as string]: "-8deg", ["--rot-to" as string]: "8deg" } as CSSProperties}
      >
        <Image src={f.src} alt="" width={f.w} height={f.h} sizes={`${width}px`} className="h-auto w-full drop-shadow-[0_10px_14px_color-mix(in_srgb,var(--cocoa)_20%,transparent)]" />
      </div>
    </div>
  );
}
