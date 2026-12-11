import { EmptyState } from "@/components/ui/feedback";

/** Contenido principal de la sección (otro agente reemplazará este componente). */
export function InventarioView() {
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">Inventario</h1>
      <EmptyState title="En construcción" description="Esta sección estará disponible pronto." />
    </>
  );
}
