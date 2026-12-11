'use client';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { cn } from './cn';
import { CloseIcon } from './icons';

interface DialogProps {
  open: boolean;
  title: ReactNode;
  description?: ReactNode;
  /** Sin `onClose` el diálogo no se puede descartar (Esc ni clic fuera). */
  onClose?: () => void;
  children: ReactNode;
  className?: string;
  /** En celular se muestra como hoja inferior que sube (pedido del POS). */
  sheet?: boolean;
}

/**
 * Modal sobre <dialog> nativo: showModal() hace el resto inerte, atrapa Tab,
 * cierra con Esc y devuelve el foco al disparador al cerrar.
 */
export function Dialog({ open, title, description, onClose, children, className, sheet = false }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const uid = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${uid}-title`}
      aria-describedby={description ? `${uid}-desc` : undefined}
      // Esc dispara "cancel": si no hay onClose se bloquea.
      onCancel={(e) => {
        e.preventDefault();
        onClose?.();
      }}
      // Clic en el backdrop (el target es el propio <dialog>).
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
      className={cn(
        // vp-dialog: entra/sale con @starting-style (motion.css); fondo de chocolate translúcido.
        'vp-dialog m-auto w-[calc(100vw-2rem)] max-w-lg rounded-[1.75rem] bg-surface p-0 text-ink shadow-3',
        sheet && 'vp-sheet',
        className,
      )}
    >
      <div className="flex flex-col gap-3 p-6">
        <div className="flex items-start gap-3">
          <h2 id={`${uid}-title`} className="flex-1 font-display text-2xl font-semibold">
            {title}
          </h2>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="press -mr-2 -mt-1 inline-flex size-11 items-center justify-center rounded-full text-muted hover:bg-surface-2 hover:text-ink focus-visible:outline-3 focus-visible:outline-focus"
            >
              <CloseIcon />
            </button>
          )}
        </div>
        {description && (
          <p id={`${uid}-desc`} className="text-base text-muted">
            {description}
          </p>
        )}
        {children}
      </div>
    </dialog>
  );
}
