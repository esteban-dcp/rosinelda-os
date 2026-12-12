import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from './cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'md' | 'lg';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-on-primary shadow-2 hover:brightness-110 hover:shadow-lift',
  secondary: 'bg-surface text-ink border border-line-strong hover:border-ink hover:bg-surface-2 disabled:opacity-70',
  ghost: 'bg-transparent text-primary-text hover:bg-surface-2 disabled:opacity-70',
  danger: 'bg-danger text-white shadow-1 hover:brightness-110',
};
/*
 * Deshabilitado legible (>= 3:1): los botones sólidos pasan a crema con texto secundario y borde
 * punteado (se ve "apagado" sin perder lectura); los de contorno/fantasma bajan al 70 %.
 */
const SOLID_DISABLED =
  'disabled:border-2 disabled:border-dashed disabled:border-line-strong disabled:bg-surface-2 disabled:text-muted disabled:shadow-none disabled:brightness-100';
// Ambos tamaños cumplen el objetivo táctil >= 44 px.
const SIZES: Record<ButtonSize, string> = {
  md: 'min-h-11 gap-2 px-4 text-base',
  lg: 'min-h-14 gap-2 px-6 text-lg',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Muestra un indicador y bloquea el botón (evita el doble envío). */
  loading?: boolean;
  icon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading = false, icon, className, children, disabled, ...p },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      {...p}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        // press: se hunde al pulsar y vuelve con resorte (motion.css).
        'press inline-flex select-none items-center justify-center whitespace-nowrap rounded-[0.95rem] font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:pointer-events-none',
        VARIANTS[variant],
        (variant === 'primary' || variant === 'danger') && !loading && SOLID_DISABLED,
        loading && 'disabled:opacity-85',
        SIZES[size],
        className,
      )}
    >
      {loading ? (
        <span
          aria-hidden
          className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none"
        />
      ) : (
        icon
      )}
      {children}
      {loading && <span className="sr-only">Cargando…</span>}
    </button>
  );
});
