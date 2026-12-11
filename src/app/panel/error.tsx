"use client";

import { ErrorState } from "@/components/ui/feedback";

export default function PanelError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <ErrorState
      title="No pudimos cargar esta sección"
      description="Inténtalo de nuevo. Si persiste, avisa al administrador."
      onRetry={reset}
    />
  );
}
