import type { Metadata } from "next";
import { TurnosScreen } from "./turnos-screen";

export const metadata: Metadata = {
  title: "Turnos · La Rosinelda",
  robots: { index: false, follow: false },
};

/**
 * Pantalla pública para la TV (sin sesión). La página es estática: no lee datos en el servidor; el cliente
 * consulta /api/public/turnos cada 5 s y solo muestra números de pedido. proxy.ts añade no-store y noindex.
 */
export default function Page() {
  return <TurnosScreen />;
}
