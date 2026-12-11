import Link from "next/link";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/guards";
import { EmptyState } from "@/components/ui/feedback";

export const metadata: Metadata = { title: "Sin permiso · La Rosinelda" };

export default async function SinPermisoPage() {
  await requireUser();
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">Sin permiso (403)</h1>
      <EmptyState
        title="No tienes permiso para ver esta sección"
        description="Tu rol no permite esta acción. Si lo necesitas, pide acceso a un administrador."
        action={
          <Link href="/panel" className="inline-flex min-h-11 items-center font-semibold text-primary-text underline">
            Volver al resumen
          </Link>
        }
      />
    </>
  );
}
