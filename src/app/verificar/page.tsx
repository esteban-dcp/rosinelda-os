import { notFound } from "next/navigation";

export const metadata = { robots: { index: false, follow: false } };

/** /verificar sin token no existe: 404 general del sitio. proxy.ts también reescribe aquí los tokens con firma inválida. */
export default function Page() {
  notFound();
}
