"use client";

import Link from "next/link";
import { ErrorState } from "@/components/ui/feedback";

export default function LoginError({ retry, reset }: { error: unknown; retry?: () => void; reset?: () => void }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-surface-2 px-4 py-16">
      <ErrorState
        className="w-full max-w-md"
        title="No pudimos abrir el ingreso"
        description="Revisa tu conexión e inténtalo de nuevo. Tu sesión y tus datos no se perdieron."
        onRetry={retry ?? reset}
      />
      <Link href="/" className="inline-flex min-h-11 items-center font-semibold text-primary-text underline decoration-2 underline-offset-4">
        Volver al sitio
      </Link>
    </main>
  );
}
