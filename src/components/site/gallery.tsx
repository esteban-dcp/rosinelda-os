import Image from "next/image";
import { WaveEdge } from "@/components/brand/drip";
import { Reveal } from "@/components/brand/motion";
import { siteArt } from "@/lib/site-media";

const KEYS = ["arte-banana-split", "arte-heladitos-de-palo", "arte-crepes", "arte-waffles"];
// Abanico de postales: cada una con su giro y altura; al pasar el cursor se endereza y sube.
const FAN = ["-rotate-[5deg] md:translate-y-6", "rotate-[3deg]", "-rotate-[2deg] md:translate-y-10", "rotate-[5deg] md:translate-y-2"];

export function Gallery() {
  const arts = KEYS.map((k) => ({ k, art: siteArt(k) })).filter((x) => x.art);
  if (arts.length === 0) return null;
  return (
    <section id="galeria" aria-labelledby="titulo-galeria" className="relative bg-surface-2">
      <WaveEdge color="var(--surface-2)" className="absolute inset-x-0 bottom-full -mb-px" />
      <div className="mx-auto max-w-6xl px-4 py-16 md:py-20">
        <h2 id="titulo-galeria" className="font-display text-4xl font-extrabold tracking-[-0.03em] sm:text-5xl">
          Para <span className="italic text-primary-text">antojarse</span>
        </h2>
        <ul
          tabIndex={0}
          aria-label="Postres de la casa (desplace para ver más)"
          className="-mx-4 mt-10 flex snap-x snap-mandatory gap-5 overflow-x-auto px-4 pb-12 pt-4 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-4 md:gap-6 md:overflow-visible md:px-0 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus rounded-lg"
        >
          {arts.map(({ k, art }, i) => (
            <li key={k} className="w-[68vw] max-w-72 shrink-0 snap-center md:w-auto md:max-w-none">
              <Reveal delayMs={i * 80}>
                <div
                  className={`${FAN[i % FAN.length]} rounded-[1.4rem] bg-surface p-2 shadow-lift transition-transform duration-[var(--dur-4)] ease-[var(--e-spring)] hover:z-10 hover:-translate-y-2 hover:rotate-0 hover:scale-[1.03] motion-reduce:transition-none`}
                >
                  <Image
                    src={art!.url}
                    alt={art!.alt}
                    width={art!.width}
                    height={art!.height}
                    sizes="(min-width: 1152px) 270px, (min-width: 768px) 24vw, 68vw"
                    quality={85}
                    className="h-auto w-full rounded-[1rem]"
                  />
                </div>
              </Reveal>
            </li>
          ))}
        </ul>
      </div>
      <WaveEdge color="var(--surface)" className="-mb-px" />
    </section>
  );
}
