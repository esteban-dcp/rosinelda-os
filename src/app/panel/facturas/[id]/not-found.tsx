import Link from "next/link";
import { EmptyState } from "@/components/ui/feedback";

export default function FacturaNoEncontrada() {
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">Factura no encontrada</h1>
      <EmptyState
        title="No encontramos esa factura"
        description="El enlace puede estar mal escrito o la factura no existe."
        action={
          <Link href="/panel/facturas" className="inline-flex min-h-11 items-center font-semibold text-primary-text underline">
            Volver a facturas
          </Link>
        }
      />
    </>
  );
}
