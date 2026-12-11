import type { Metadata } from "next";
import { BrandMark } from "@/components/brand/brand-mark";
import { DripEdge } from "@/components/brand/drip";
import { RetryButton } from "./retry-button";

export const metadata: Metadata = {
  title: "Sin conexión · La Rosinelda",
  robots: { index: false },
};

/** Estática: el service worker (public/sw.js) la precachea y la sirve cuando una navegación falla por red. */
export default function OfflinePage() {
  return (
    <main className="relative flex flex-1 flex-col items-center justify-center gap-5 overflow-hidden bg-surface-2 px-4 pb-[max(5rem,env(safe-area-inset-bottom))] pt-28 text-center">
      <DripEdge color="var(--primary-strong)" className="absolute inset-x-0 top-0" />
      <span className="grid size-28 place-items-center rounded-full bg-plate p-2 shadow-lift ring-4 ring-brand-3">
        <BrandMark size={96} alt="La Rosinelda" className="h-full w-auto" />
      </span>
      <h1 className="text-balance font-display text-4xl font-extrabold tracking-[-0.03em]">Sin conexión, reintenta</h1>
      <p className="max-w-md text-lg text-muted">
        No hay internet en este equipo. Mientras tanto no se puede cobrar ni facturar; revisa el Wi-Fi o los datos y vuelve a intentar.
      </p>
      <RetryButton />
    </main>
  );
}
