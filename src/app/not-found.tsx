import Link from "next/link";
import { BrandMark } from "@/components/brand/brand-mark";

export const metadata = { title: "Página no encontrada · La Rosinelda" };

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-5 bg-surface-2 px-4 py-20 text-center">
      <BrandMark size={96} className="size-24 rounded-full" />
      <h1 className="text-balance font-display text-4xl font-semibold">Este sabor se nos acabó</h1>
      <p className="max-w-md text-lg text-muted">
        La página que buscas no existe o se derritió en el camino. Volvamos al mostrador.
      </p>
      <Link
        href="/"
        className="inline-flex min-h-14 items-center rounded-md bg-primary px-6 text-lg font-semibold text-on-primary shadow-2 transition hover:brightness-110 active:scale-[0.98]"
      >
        Volver al inicio
      </Link>
    </main>
  );
}
