"use client";

import Link from "next/link";
import { ErrorState } from "@/components/ui/feedback";

/** El catálogo del POS no cargó (BD o red): se explica y se ofrece reintentar sin perder la sesión. */
export default function PosError({ retry, reset }: { error: unknown; retry?: () => void; reset?: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3">
      <ErrorState
        className="w-full"
        title="No pudimos cargar los productos"
        description="Puede ser la conexión. Reintenta en unos segundos; ningún pedido se pierde porque aún no se cobró nada."
        onRetry={retry ?? reset}
      />
      <Link href="/panel" className="inline-flex min-h-11 items-center font-semibold text-primary-text underline">
        Ir al resumen
      </Link>
    </div>
  );
}
