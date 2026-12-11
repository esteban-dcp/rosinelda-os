import Image from "next/image";
import { Reveal } from "@/components/brand/motion";
import { getPublicSettings } from "@/lib/services/public-site-data";
import { siteArt } from "@/lib/site-media";

export async function About() {
  const s = await getPublicSettings();
  const art = siteArt("arte-copa-rosinelda");
  return (
    <section id="nosotros" aria-labelledby="titulo-nosotros" className="mx-auto max-w-6xl px-4 py-14 md:py-20">
      <div className="grid items-center gap-10 md:grid-cols-[5fr_6fr] md:gap-16">
        {art && (
          <Reveal className="mx-auto w-full max-w-sm md:max-w-none">
            <Image
              src={art.url}
              alt={art.alt}
              width={art.width}
              height={art.height}
              sizes="(min-width: 768px) 40vw, 90vw"
              className="h-auto w-full rotate-[-2deg] rounded-lg border-8 border-surface shadow-3"
            />
          </Reveal>
        )}
        <Reveal delayMs={80}>
          <p className="font-semibold uppercase tracking-widest text-primary-text">Quiénes somos</p>
          <h2 id="titulo-nosotros" className="mt-2 text-balance font-display text-3xl font-semibold sm:text-4xl">
            Una heladería de barrio, en Ibarra desde {s.since}
          </h2>
          <div className="mt-5 space-y-4 text-lg leading-relaxed">
            <p>
              <strong>{s.businessName}</strong> nació como una heladería y hoy es también frutería y cafetería
              artesanal. Seguimos preparando el helado de paila como se hacía antes: a mano, con fruta de
              verdad y sin atajos.
            </p>
            <p className="text-muted">
              Nuestros productos son 100% naturales. Pasa por{s.address ? ` ${s.address}` : " el local"}
              {s.hours ? `; te esperamos ${s.hours}.` : "."}
            </p>
          </div>
          <dl className="mt-8 flex flex-wrap gap-x-10 gap-y-4 border-t border-line pt-6">
            {[
              ["Desde", s.since],
              ["Helado", "de paila"],
              ["Ingredientes", "100% naturales"],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-sm uppercase tracking-wider text-muted">{k}</dt>
                <dd className="font-display text-2xl font-semibold text-primary-text">{v}</dd>
              </div>
            ))}
          </dl>
        </Reveal>
      </div>
    </section>
  );
}
