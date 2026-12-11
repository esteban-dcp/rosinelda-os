import type { Metadata } from "next";
import Link from "next/link";
import { DripEdge } from "@/components/brand/drip";
import { Fruit } from "@/components/brand/fruit";
import { LogoReveal } from "@/components/brand/logo-reveal";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Ingresar · La Rosinelda" };

export default function LoginPage() {
  return (
    <main className="grid min-h-dvh w-full lg:grid-cols-[1.1fr_1fr]">
      {/* Mostrador de marca: el mismo chorreado, sello y fruta del sitio */}
      <section aria-hidden className="relative isolate overflow-hidden bg-primary text-on-primary">
        <DripEdge color="var(--cocoa)" animate={false} className="absolute inset-x-0 top-0" />
        <div className="relative flex h-full flex-col justify-between gap-8 px-6 pb-8 pt-20 sm:px-10 lg:px-14 lg:pb-14 lg:pt-28">
          {/* VIBE-PACK: el logo se arma al cargar (logo-reveal.tsx) */}
          <LogoReveal title="" className="size-24 items-center justify-center rounded-full bg-plate p-2 shadow-lift ring-4 ring-brand-3 lg:size-44 lg:p-3.5" />
          <div>
            <p className="max-w-md text-balance font-display text-5xl font-extrabold leading-[0.98] tracking-[-0.035em] lg:text-7xl">
              Hoy también <span className="italic text-accent">se sirve</span> felicidad.
            </p>
            <p className="mt-4 max-w-sm text-lg text-on-primary/85 max-lg:hidden">
              Caja, catálogo, inventario y facturas de La Rosinelda, en un solo mostrador.
            </p>
          </div>
        </div>
        <Fruit name="fresa" width={92} depth={30} rotate={-14} className="right-[12%] top-[22%] max-lg:right-[6%] max-lg:top-16 max-lg:w-16!" />
        <Fruit name="kiwi" width={84} depth={-24} className="bottom-[18%] right-[8%] max-lg:hidden" />
        <Fruit name="cereza" width={54} depth={36} rotate={10} className="right-[34%] top-[40%] max-lg:hidden" />
      </section>

      <div className="flex items-center justify-center bg-surface px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <header className="mb-6">
            <h1 className="font-display text-4xl font-extrabold tracking-[-0.03em]">Ingresar al panel</h1>
            <p className="mt-1 text-muted">Usa tu correo de La Rosinelda.</p>
          </header>
          <section className="vp-rise rounded-[1.75rem] border border-line bg-surface p-5 shadow-lift sm:p-6">
            <LoginForm />
          </section>
          <p className="mt-6 text-center">
            <Link href="/" className="inline-flex min-h-11 items-center font-semibold text-primary-text underline decoration-2 underline-offset-4">
              Volver al sitio
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
