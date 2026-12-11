import Image from "next/image";
import { Reveal } from "@/components/brand/motion";
import { formatCents } from "@/components/ui/format";
import { getLivePromotions } from "@/lib/services/public-site-data";

const dateFmt = new Intl.DateTimeFormat("es-EC", { day: "numeric", month: "long", timeZone: "America/Guayaquil" });

// Inclinaciones de "cupón pegado en la vitrina"; al pasar el cursor se enderezan y suben.
const TILT = ["-rotate-2", "rotate-[1.5deg]", "-rotate-1", "rotate-2"];

export async function Promotions() {
  const promos = await getLivePromotions();
  if (promos.length === 0) return null;
  return (
    <section id="promociones" aria-labelledby="titulo-promos" className="relative bg-brand-2-soft">
      <div className="mx-auto max-w-6xl px-4 py-16 md:py-20">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 id="titulo-promos" className="font-display text-4xl font-extrabold tracking-[-0.03em] sm:text-5xl">
            Promos de hoy
          </h2>
          <p className="max-w-xs text-muted">Se aplican solas en caja. Solo tienes que pedir.</p>
        </div>
        <ul className="mt-10 grid gap-8 md:grid-cols-2 lg:grid-cols-3">
          {promos.map((p, i) => {
            const big = p.kind === "percent" ? `−${p.value}%` : `−${formatCents(p.value)}`;
            const target =
              p.scope === "product" ? p.productName : p.scope === "category" ? p.categoryName : "Todo el menú";
            return (
              <li key={p.id}>
                <Reveal delayMs={i * 70} className="h-full">
                  <article
                    className={`group h-full ${TILT[i % TILT.length]} transition-transform duration-[var(--dur-3)] ease-[var(--e-spring)] hover:-translate-y-1.5 hover:rotate-0 motion-reduce:transition-none`}
                  >
                    {/* Sombra con drop-shadow para que siga la silueta del cupón (muescas incluidas) */}
                    <div className="h-full drop-shadow-[0_14px_22px_color-mix(in_srgb,var(--rosi-cafe)_24%,transparent)]">
                      <div className="vp-ticket flex h-full flex-col bg-accent text-on-accent">
                        <div className="relative flex items-center gap-4 p-5 pb-4">
                          <p
                            className="flex size-24 shrink-0 -rotate-6 items-center justify-center rounded-full bg-primary text-center font-display text-[1.6rem] font-extrabold leading-none tracking-tight text-on-primary shadow-2 transition-transform duration-[var(--dur-3)] ease-[var(--e-bouncy)] group-hover:rotate-6 group-hover:scale-105 motion-reduce:transition-none"
                            data-num
                          >
                            <span className="sr-only">Descuento: </span>
                            {big}
                          </p>
                          <div className="min-w-0">
                            <h3 className="font-display text-2xl font-extrabold leading-tight tracking-[-0.02em]">{p.name}</h3>
                            {target && <p className="mt-1 inline-flex rounded-pill bg-plate/70 px-2.5 py-0.5 text-sm font-bold">{target}</p>}
                          </div>
                          {p.imageUrl && (
                            <Image
                              src={p.imageUrl}
                              alt=""
                              width={160}
                              height={160}
                              sizes="142px"
                              quality={85}
                              className="ml-auto size-20 shrink-0 rounded-full object-cover ring-4 ring-plate"
                            />
                          )}
                        </div>
                        <div aria-hidden className="mx-5 border-t-2 border-dashed border-on-accent/35" />
                        <div className="flex flex-1 flex-col gap-2 p-5 pt-4">
                          {p.description && <p>{p.description}</p>}
                          {p.endsAt && (
                            <p className="mt-auto text-sm font-bold">Hasta el {dateFmt.format(new Date(p.endsAt))}</p>
                          )}
                        </div>
                      </div>
                    </div>
                  </article>
                </Reveal>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
