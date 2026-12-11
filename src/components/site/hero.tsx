import Image from "next/image";
import Link from "next/link";
import { Reveal } from "@/components/brand/motion";
import { siteArt } from "@/lib/site-media";

export function Hero() {
  const cover = siteArt("portada");
  return (
    <section aria-labelledby="titulo-hero" className="relative overflow-hidden bg-surface-2">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 pb-10 pt-10 md:pb-14 md:pt-16">
        <Reveal className="relative max-w-3xl">
          <p className="inline-block -rotate-2 rounded-pill bg-accent px-4 py-1 text-sm font-bold uppercase tracking-widest text-on-accent shadow-1">
            Desde 1988
          </p>
          <h1
            id="titulo-hero"
            className="mt-4 text-balance font-display text-4xl font-semibold leading-[1.05] text-ink sm:text-5xl lg:text-6xl"
          >
            El placer de saborear,{" "}
            <span className="text-primary-text">hecho en paila</span> a la manera de siempre
          </h1>
          <p className="mt-4 max-w-xl text-lg text-muted">
            Heladería, frutería y cafetería artesanal en Ibarra. Cuatro décadas de sabores naturales.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/#menu"
              className="inline-flex min-h-14 items-center rounded-md bg-primary px-6 text-lg font-semibold text-on-primary shadow-2 transition hover:brightness-110 active:scale-[0.98]"
            >
              Ver el menú
            </Link>
            <Link
              href="/#visitanos"
              className="inline-flex min-h-14 items-center rounded-md border border-line-strong bg-surface px-6 text-lg font-semibold text-ink transition hover:bg-surface-2 active:scale-[0.98]"
            >
              Cómo llegar
            </Link>
          </div>
        </Reveal>
        {cover && (
          <Reveal delayMs={120}>
            <Image
              src={cover.url}
              alt={cover.alt}
              width={cover.width}
              height={cover.height}
              priority
              sizes="(min-width: 1152px) 1120px, 100vw"
              className="h-auto w-full rounded-lg shadow-3"
            />
          </Reveal>
        )}
      </div>
    </section>
  );
}
