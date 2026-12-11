import Image from "next/image";
import Link from "next/link";
import { Fragment, Suspense } from "react";
import { Fruit } from "@/components/brand/fruit";
import { LogoReveal } from "@/components/brand/logo-reveal";
import { WaveEdge } from "@/components/brand/drip";
import { getIceCreamOfTheDayName, getPublicSettings } from "@/lib/services/public-site-data";
import { ArrowIcon, PinIcon } from "./icons";
import { OpenStatus } from "./open-status";
import { productPhoto } from "./photos";

/** Subrayado de "crema" con gotas que caen una vez al cargar (motion.css: .vp-drip-once). */
function DripUnderline() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 300 46"
      preserveAspectRatio="none"
      className="vp-drip-once pointer-events-none absolute -bottom-[0.42em] left-0 h-[0.62em] w-full"
      style={{ fill: "var(--primary-strong)" }}
    >
      <path d="M4 10 C40 2 80 14 120 8 S200 2 240 9 S286 12 296 6 L296 14 C260 20 220 12 180 16 S100 22 60 16 S18 18 4 18 Z" />
      <path className="dr" style={{ ["--d" as string]: 0 }} d="M66 14 Q70 14 70 20 L70 30 A5 5 0 0 1 60 30 L60 20 Q60 14 64 14 Z" />
      <path className="dr" style={{ ["--d" as string]: 1 }} d="M171 13 Q175 13 175 19 L175 38 A6 6 0 0 1 163 38 L163 19 Q163 13 167 13 Z" />
      <path className="dr" style={{ ["--d" as string]: 2 }} d="M246 10 Q249 10 249 15 L249 23 A4 4 0 0 1 241 23 L241 15 Q241 10 244 10 Z" />
    </svg>
  );
}

const WORDS = ["El", "placer", "de"];

async function HeroStatus() {
  const s = await getPublicSettings();
  return s.hours ? <OpenStatus hours={s.hours} /> : null;
}

/** Chip "Helado del día: <sabor>": solo si hubo ventas de sabores esta semana (si la lectura falla, no se muestra). */
async function IceCreamOfTheDayChip() {
  let name: string | null = null;
  try {
    name = await getIceCreamOfTheDayName();
  } catch {
    return null;
  }
  if (!name) return null;
  return (
    <p className="vp-rise inline-flex min-h-9 items-center gap-2 rounded-pill bg-brand-3 px-3.5 py-1 text-sm font-semibold text-on-accent">
      <span aria-hidden className="size-2.5 rounded-full bg-on-accent" />
      <span>
        Helado del día: <span className="font-display italic">{name}</span>
      </span>
    </p>
  );
}

export function Hero() {
  const main = productPhoto("Copa Rosinelda");
  const side1 = productPhoto("Waffles", "card");
  const side2 = productPhoto("Helados de palo", "card");
  return (
    <section aria-labelledby="titulo-hero" className="relative isolate overflow-x-clip bg-surface-2">
      <Fruit name="naranja" width={130} depth={-50} rotate={-20} className="-left-8 top-28 hidden opacity-80 lg:block" />
      <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-6 pt-8 sm:pt-12 lg:grid-cols-[1.08fr_1fr] lg:gap-6 lg:pb-10 lg:pt-14">
        <div className="relative z-10">
          {/* VIBE-PACK: el logo se arma al cargar y otra vez al pasar el cursor (logo-reveal.tsx) */}
          <div className="mb-6 flex items-center gap-4">
            <LogoReveal
              className="size-32 shrink-0 items-center justify-center rounded-full bg-plate p-3 shadow-lift ring-4 ring-brand-3 sm:size-40 lg:size-44"
              svgClassName="h-full"
            />
            <div className="flex flex-col items-start gap-2">
              <Suspense fallback={<div className="h-9" />}>
                <HeroStatus />
              </Suspense>
              <Suspense fallback={null}>
                <IceCreamOfTheDayChip />
              </Suspense>
            </div>
          </div>
          <h1
            id="titulo-hero"
            className="text-balance font-display text-[clamp(2.75rem,8vw,5.25rem)] font-extrabold leading-[0.98] tracking-[-0.04em] text-ink"
          >
            {WORDS.map((w, i) => (
              <Fragment key={w}>
                <span className="vp-word" style={{ ["--i" as string]: i }}>
                  {w}
                </span>{" "}
              </Fragment>
            ))}
            <span className="vp-word relative inline-block text-primary-text" style={{ ["--i" as string]: 3 }}>
              <span className="italic">saborear</span>
              <DripUnderline />
            </span>
          </h1>
          <p className="vp-word mt-9 max-w-md text-lg leading-relaxed text-muted sm:text-xl" style={{ ["--i" as string]: 5 }}>
            Helado de paila hecho a mano en Ibarra desde 1988. Fruta de verdad, copas generosas, crepes, waffles y café.
          </p>
          <div className="vp-word mt-8 flex flex-wrap items-center gap-x-6 gap-y-3" style={{ ["--i" as string]: 6 }}>
            <Link
              href="/#menu"
              className="press group inline-flex min-h-14 items-center gap-3 rounded-pill bg-primary pl-7 pr-2 text-lg font-semibold text-on-primary shadow-lift hover:brightness-110"
            >
              Ver la carta
              <span className="inline-flex size-10 items-center justify-center rounded-full bg-on-primary/15 transition-transform duration-[var(--dur-2)] ease-[var(--e-spring)] group-hover:translate-x-1 motion-reduce:transition-none">
                <ArrowIcon />
              </span>
            </Link>
            <Link
              href="/#visitanos"
              className="press inline-flex min-h-12 items-center gap-2 rounded-md px-1 text-lg font-semibold text-ink underline decoration-brand-2 decoration-[3px] underline-offset-[6px] hover:text-primary-text hover:decoration-brand-1"
            >
              <PinIcon className="text-primary-text" />
              Cómo llegar
            </Link>
          </div>
        </div>

        {/* Collage: copa en arco, dos fotos "polaroid", discos de color y fruta con parallax */}
        <div className="relative mx-auto aspect-[5/5.4] w-full max-w-[30rem] sm:max-w-[32rem] lg:mr-0">
          {/* Discos de color del Vibe Pack detrás de la copa: amarillo y celeste */}
          <div aria-hidden className="absolute -right-6 -top-4 -z-10 aspect-square w-[62%] rounded-full bg-brand-3 sm:-right-12" />
          <div aria-hidden className="absolute -left-6 bottom-[16%] -z-10 aspect-square w-[36%] rounded-full bg-brand-2 sm:-left-10" />
          {main && (
            <div className="absolute inset-x-[9%] top-0 bottom-[6%] overflow-hidden rounded-t-[999px] rounded-b-[2.5rem] bg-surface shadow-lift ring-8 ring-surface">
              <Image
                src={main.url}
                alt={main.alt}
                fill
                priority
                fetchPriority="high"
                sizes="(min-width: 1024px) 1170px, 225vw"
                quality={85}
                className="object-cover object-[52%_50%] scale-[1.35]"
              />
            </div>
          )}
          {side1 && (
            <div className="absolute -left-1 bottom-0 w-[38%] -rotate-[7deg] rounded-[1.25rem] bg-surface p-1.5 shadow-lift transition-transform duration-[var(--dur-3)] ease-[var(--e-spring)] hover:-rotate-2 motion-reduce:transition-none sm:-left-4">
              <Image src={side1.url} alt={side1.alt} width={400} height={300} sizes="270px" quality={85} className="aspect-[4/3.4] w-full rounded-[0.9rem] object-cover" />
            </div>
          )}
          {side2 && (
            <div className="absolute -right-1 top-[14%] w-[32%] rotate-[6deg] rounded-[1.25rem] bg-surface p-1.5 shadow-lift transition-transform duration-[var(--dur-3)] ease-[var(--e-spring)] hover:rotate-1 motion-reduce:transition-none sm:-right-3">
              <Image src={side2.url} alt={side2.alt} width={400} height={300} sizes="320px" quality={85} className="aspect-[3/3.6] w-full rounded-[0.9rem] object-cover" />
            </div>
          )}
          <Fruit name="fresa" width={78} depth={50} rotate={-12} className="left-[6%] top-[4%]" />
          <Fruit name="kiwi" width={70} depth={-34} className="right-[2%] top-[48%] max-sm:hidden" />
          <Fruit name="cereza" width={46} depth={60} rotate={8} className="left-[36%] -bottom-6" />
          <Fruit name="frambuesa" width={54} depth={-40} rotate={14} className="right-[22%] -top-4" />
        </div>
      </div>
      <WaveEdge color="var(--primary-strong)" className="relative z-10 -mb-px" />
    </section>
  );
}
