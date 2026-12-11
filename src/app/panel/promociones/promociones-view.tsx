import { EmptyState } from "@/components/ui/feedback";

/** Contenido principal de la sección (otro agente reemplazará este componente). */
export function PromocionesView() {
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">Promociones</h1>
      <EmptyState title="En construcción" description="Esta sección estará disponible pronto." />
    </>
  );
}
