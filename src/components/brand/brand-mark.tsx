import Image from 'next/image';

export interface BrandMarkProps {
  /** Lado en px del logo. */
  size?: number;
  /** 'full' = logo con nombre; 'mark' = solo isotipo. Hoy ambos usan el mismo archivo. */
  variant?: 'full' | 'mark';
  className?: string;
}

/**
 * VIBE-PACK: logo. Hoy renderiza public/brand/logo.webp (provisional).
 * Para sustituirlo por el SVG del Vibe Pack: reemplazar el <Image> por el SVG
 * (inline o /brand/logo.svg) manteniendo estas props y el alt.
 */
export function BrandMark({ size = 96, variant = 'full', className }: BrandMarkProps) {
  return (
    <Image
      src="/brand/logo.webp"
      alt="La Rosinelda, heladería artesanal"
      width={size}
      height={size}
      data-variant={variant}
      className={className}
      priority={size >= 96}
    />
  );
}
