"use client";
import { ErrorState } from "@/components/ui/feedback";

export default function SiteError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto max-w-2xl px-4 py-20">
      <ErrorState
        title="No pudimos cargar la página"
        description="Algo falló de nuestro lado. Inténtalo de nuevo en un momento."
        onRetry={reset}
      />
    </div>
  );
}
