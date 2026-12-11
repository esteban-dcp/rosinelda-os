import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from './cn';

export interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: ReactNode;
  error?: string | undefined;
  /** Oculta la etiqueta visualmente (sigue para lectores de pantalla). */
  hideLabel?: boolean;
  containerClassName?: string;
}

/** Input con etiqueta, ayuda y error asociados por aria-describedby / aria-invalid. */
export const Field = forwardRef<HTMLInputElement, FieldProps>(function Field(
  { label, hint, error, hideLabel, containerClassName, className, id, ...p },
  ref,
) {
  const auto = useId();
  const fid = id ?? auto;
  const describedBy =
    [hint && !error ? `${fid}-hint` : '', error ? `${fid}-error` : '', p['aria-describedby'] ?? '']
      .filter(Boolean)
      .join(' ') || undefined;
  return (
    <div className={cn('flex flex-col gap-1.5', containerClassName)}>
      <label htmlFor={fid} className={cn('text-sm font-semibold text-ink', hideLabel && 'sr-only')}>
        {label}
      </label>
      <input
        ref={ref}
        {...p}
        id={fid}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn(
          'min-h-11 w-full rounded-md border border-line-strong bg-surface px-3 text-base text-ink placeholder:text-muted focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus disabled:cursor-not-allowed disabled:bg-surface-2 aria-[invalid=true]:border-error',
          className,
        )}
      />
      {hint && !error && (
        <span id={`${fid}-hint`} className="text-sm text-muted">
          {hint}
        </span>
      )}
      {error && (
        <span id={`${fid}-error`} role="alert" className="text-sm font-semibold text-error">
          {error}
        </span>
      )}
    </div>
  );
});
