import Image from "next/image";
import { Reveal } from "@/components/brand/motion";
import { siteArt } from "@/lib/site-media";

const KEYS = ["arte-banana-split", "arte-heladitos-de-palo", "arte-crepes", "arte-waffles"];

export function Gallery() {
  const arts = KEYS.map((k) => ({ k, art: siteArt(k) })).filter((x) => x.art);
  if (arts.length === 0) return null;
  return (
    <section id="galeria" aria-labelledby="titulo-galeria" className="bg-surface-2">
      <div className="mx-auto max-w-6xl px-4 py-14 md:py-20">
        <h2 id="titulo-galeria" className="font-display text-3xl font-semibold sm:text-4xl">
          Para antojarse
        </h2>
        <ul className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-6">
          {arts.map(({ k, art }, i) => (
            <li key={k} className={i % 2 === 1 ? "md:mt-10" : undefined}>
              <Reveal delayMs={i * 80}>
                <Image
                  src={art!.url}
                  alt={art!.alt}
                  width={art!.width}
                  height={art!.height}
                  sizes="(min-width: 1152px) 270px, (min-width: 768px) 24vw, 46vw"
                  className={`h-auto w-full rounded-lg shadow-2 transition-transform duration-300 motion-reduce:transition-none hover:-translate-y-1 ${
                    i % 2 ? "rotate-1" : "-rotate-1"
                  }`}
                />
              </Reveal>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
