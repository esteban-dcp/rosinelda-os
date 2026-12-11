import type { ReactNode } from 'react';
import { cn } from './cn';
import { Button } from './button';
import { EmptyArt } from '@/components/brand/empty-art';

interface StateProps {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  /** Ilustración superior; por defecto la paila vacía en EmptyState. `null` la quita. */
  art?: ReactNode;
}

function Block({ title, description, action, className, tone, art }: StateProps & { tone: 'neutral' | 'error' }) {
  return (
    <div
      className={cn(
        'vp-rise flex flex-col items-center gap-3 rounded-[1.5rem] px-6 py-10 text-center',
        tone === 'error' ? 'bg-error-bg text-error' : 'bg-surface-2 text-ink',
        className,
      )}
    >
      {art}
      <p className="font-display text-xl font-semibold">{title}</p>
      {description && <p className={cn('max-w-sm text-base', tone === 'neutral' && 'text-muted')}>{description}</p>}
      {action}
    </div>
  );
}

export const EmptyState = ({ art = <EmptyArt />, ...p }: StateProps) => <Block {...p} art={art} tone="neutral" />;

/** Error visible y anunciado (role="alert"); con `onRetry` ofrece reintentar. */
export function ErrorState({
  title = 'Algo salió mal',
  description,
  onRetry,
  className,
}: Partial<StateProps> & { onRetry?: () => void }) {
  return (
    <div role="alert">
      <Block
        title={title}
        description={description}
        className={className}
        tone="error"
        action={
          onRetry ? (
            <Button variant="secondary" onClick={onRetry}>
              Reintentar
            </Button>
          ) : undefined
        }
      />
    </div>
  );
}
