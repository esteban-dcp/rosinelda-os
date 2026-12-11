import type { ReactNode } from 'react';
import { cn } from './cn';
import { Button } from './button';

interface StateProps {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}

function Block({ title, description, action, className, tone }: StateProps & { tone: 'neutral' | 'error' }) {
  return (
    <div
      className={cn(
        'flex flex-col items-center gap-3 rounded-lg px-6 py-12 text-center',
        tone === 'error' ? 'bg-error-bg text-error' : 'bg-surface-2 text-ink',
        className,
      )}
    >
      <p className="font-display text-xl font-semibold">{title}</p>
      {description && <p className={cn('max-w-sm text-base', tone === 'neutral' && 'text-muted')}>{description}</p>}
      {action}
    </div>
  );
}

export const EmptyState = (p: StateProps) => <Block {...p} tone="neutral" />;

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
