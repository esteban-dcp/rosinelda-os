"use client";

import { Open_Sans } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";

const myriadPro = localFont({ src: "./fonts/MyriadPro-Bold.otf", variable: "--font-myriad", weight: "700", display: "swap" });
const openSans = Open_Sans({ variable: "--font-open-sans", subsets: ["latin"], style: ["normal", "italic"] });

/**
 * Fallo del layout raíz: reemplaza todo el documento (por eso trae su propio <html>, estilos y
 * fuente). Sin dependencias de datos ni de sesión; sigue el tema del sistema.
 */
export default function GlobalError({ retry, reset }: { error: unknown; retry?: () => void; reset?: () => void }) {
  const again = () => (retry ?? reset ?? (() => window.location.reload()))();
  return (
    <html lang="es" className={`${myriadPro.variable} ${openSans.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <title>Algo se derritió · La Rosinelda</title>
        <main className="relative flex flex-1 flex-col items-center justify-center gap-5 overflow-hidden bg-surface-2 px-4 py-20 text-center">
          <div aria-hidden className="absolute inset-x-0 top-0 h-3 bg-primary" />
          <span className="grid size-28 place-items-center rounded-full bg-plate p-3 shadow-lift ring-4 ring-brand-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- documento aislado: sin optimizador */}
            <img src="/brand/emblem.svg" alt="La Rosinelda" width={88} height={88} className="h-full w-auto" />
          </span>
          <h1 className="text-balance font-display text-4xl font-extrabold tracking-[-0.03em] text-ink sm:text-5xl">
            Algo se nos <span className="italic text-primary-text">derritió</span>
          </h1>
          <p className="max-w-md text-lg text-muted">
            La página no pudo cargar. Tus datos están a salvo: vuelve a intentarlo en un momento.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={again}
              className="press inline-flex min-h-14 items-center rounded-pill bg-primary px-7 text-lg font-semibold text-on-primary shadow-lift focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              Reintentar
            </button>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- recarga completa a propósito */}
            <a href="/" className="inline-flex min-h-14 items-center px-3 text-lg font-semibold text-primary-text underline decoration-2 underline-offset-4">
              Ir al inicio
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
