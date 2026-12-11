'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '@/components/ui/cn';

/**
 * VIBE-PACK: micro-animación. Aparición suave al entrar en pantalla.
 * Para sustituirla: cambiar duración/curva/distancia en src/styles/brand.css
 * (--motion-*, .vp-reveal) o reemplazar este componente manteniendo su API.
 *
 * Sin JS el contenido queda visible; con prefers-reduced-motion no se anima.
 */
export function Reveal({
  children,
  className,
  delayMs = 0,
}: {
  children: ReactNode;
  className?: string;
  delayMs?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.dataset.state = 'hidden';
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        // Dos frames para que el estado oculto se pinte antes de la transición.
        requestAnimationFrame(() => requestAnimationFrame(() => (el.dataset.state = 'shown')));
        io.disconnect();
      },
      { threshold: 0.15 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={cn('vp-reveal', className)}
      style={delayMs ? { transitionDelay: `${delayMs}ms` } : undefined}
    >
      {children}
    </div>
  );
}
