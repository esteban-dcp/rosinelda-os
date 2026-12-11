import { EmptyState } from "@/components/ui/feedback";

/** Contenido principal del resumen (otro agente reemplazará este componente). */
export function ResumenView() {
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">Resumen</h1>
      <EmptyState title="En construcción" description="Esta sección estará disponible pronto." />
    </>
  );
}
