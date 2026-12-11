import { EmptyState } from "@/components/ui/feedback";

/** Contenido principal de la sección (otro agente reemplazará este componente). */
export function PosView() {
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">Punto de venta</h1>
      <EmptyState title="En construcción" description="Esta sección estará disponible pronto." />
    </>
  );
}
