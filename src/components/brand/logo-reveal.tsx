import { cn } from "@/components/ui/cn";
import { LogoReplay } from "./logo-replay";
import { LogoSvg, type LogoVariant } from "./logo-svg";

/**
 * VIBE-PACK: micro-animación protagonista. El logo "se arma" al cargar: los trazos aparecen
 * por grupos de color (nombre → base del helado → beige → café → amarillo → rojo → banda → lema),
 * con opacity + transform y resorte linear(), ≤ 1,2 s; luego queda estático. Al pasar el cursor
 * o tocarlo se vuelve a armar (más suave). CSS en src/styles/motion.css (.vp-logo).
 * Con prefers-reduced-motion se muestra estático.
 *
 * Para sustituirla: reemplazar este componente manteniendo sus props, o cambiar los
 * keyframes vp-logo-* en motion.css (duración/escalonado: --logo-duration, --logo-stagger).
 */
export function LogoReveal({
  variant = "full",
  playOnLoad = true,
  title,
  className,
  svgClassName,
}: {
  variant?: LogoVariant;
  /** false: estático al cargar; solo se arma al pasar el cursor o tocar (cabecera). */
  playOnLoad?: boolean;
  title?: string;
  className?: string;
  svgClassName?: string;
}) {
  return (
    <LogoReplay className={cn("inline-flex", className)}>
      <LogoSvg variant={variant} title={title} play={playOnLoad ? "load" : undefined} className={cn("h-full w-auto", svgClassName)} />
    </LogoReplay>
  );
}
