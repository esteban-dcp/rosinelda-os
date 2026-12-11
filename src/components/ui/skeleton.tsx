import { cn } from './cn';

/** Esqueleto de carga (el brillo se detiene con prefers-reduced-motion; ver brand.css). */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn('vp-skeleton h-4 rounded-md', className)} />;
}
