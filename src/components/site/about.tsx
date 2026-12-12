import Image from "next/image";
import { Fruit } from "@/components/brand/fruit";
import { Reveal } from "@/components/brand/motion";
import { getPublicSettings } from "@/lib/services/public-site-data";
import { siteArt } from "@/lib/site-media";

/** Pegatinas "de vitrina": cada una con su tinte y su inclinación. */
const STICKERS = [
  { tone: "bg-brand-3-soft", rot: "-rotate-3" },
  { tone: "bg-brand-1-soft", rot: "rotate-2" },
  { tone: "bg-brand-2-soft", rot: "-rotate-1" },
];

export async function About() {
  const s = await getPublicSettings();
  const art = siteArt("arte-copa-rosinelda");
  const facts = [
    ["Desde", s.since],
    ["Hecho", "en paila, a mano"],
    ["Ingredientes", "100% naturales"],
  ];
  return (
    <section id="nosotros" aria-labelledby="titulo-nosotros" className="relative mx-auto max-w-6xl overflow-x-clip px-4 pb-16 pt-28 md:pb-24 md:pt-36">
      <div className="grid items-center gap-12 md:grid-cols-[5fr_6fr] md:gap-16">
        {art && (
          <Reveal className="relative mx-auto w-full max-w-sm md:max-w-none">
            <div className="relative -rotate-3 rounded-[1.5rem] bg-surface p-2.5 shadow-lift transition-transform duration-[var(--dur-4)] ease-[var(--e-spring)] hover:rotate-0 motion-reduce:transition-none">
              {/* cinta adhesiva */}
              <span aria-hidden className="absolute -top-3 left-1/2 z-10 h-7 w-28 -translate-x-1/2 rotate-2 rounded-sm bg-accent/70" />
              <Image
                src={art.url}
                alt={art.alt}
                width={art.width}
                height={art.height}
                sizes="(min-width: 768px) 40vw, 90vw"
                quality={85}
                className="h-auto w-full rounded-[1.1rem]"
              />
            </div>
            <Fruit name="frambuesa" width={64} depth={-36} rotate={-10} className="-right-4 top-10" />
            <Fruit name="kiwi" width={74} depth={44} className="-bottom-6 -left-6" />
          </Reveal>
        )}
        <Reveal delayMs={80}>
          <h2 id="titulo-nosotros" className="text-balance font-display text-4xl font-extrabold leading-[1.02] tracking-[-0.03em] sm:text-5xl">
            Una heladería de barrio, en Ibarra desde <span className="italic text-primary-text">{s.since}</span>
          </h2>
          <div className="mt-6 max-w-[60ch] space-y-4 text-lg leading-relaxed">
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
          <dl className="mt-9 flex flex-wrap gap-3">
            {facts.map(([k, v], i) => (
              <div
                key={k}
                className={`${STICKERS[i]!.tone} ${STICKERS[i]!.rot} rounded-[1.25rem] px-5 py-3 transition-transform duration-[var(--dur-3)] ease-[var(--e-bouncy)] hover:rotate-0 hover:scale-105 motion-reduce:transition-none`}
              >
                <dt className="text-xs font-bold uppercase tracking-[0.14em] text-ink">{k}</dt>
                <dd className="font-display text-2xl font-bold text-ink">{v}</dd>
              </div>
            ))}
          </dl>
          {s.loyaltyEnabled && (
            <p className="mt-6 inline-flex max-w-full items-center gap-3 rounded-[1.25rem] bg-accent px-5 py-3 text-on-accent">
              <span aria-hidden className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-plate font-display text-lg font-extrabold text-cocoa">
                {s.loyaltyEvery}
              </span>
              <span className="min-w-0 font-semibold">
                <span className="block text-xs font-bold uppercase tracking-[0.14em]">Programa de puntos</span>
                Cada {s.loyaltyEvery} compras, un helado gratis. Pide que te identifiquen en caja.
              </span>
            </p>
          )}
        </Reveal>
      </div>
    </section>
  );
}
