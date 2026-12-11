import Image from "next/image";
import { Reveal } from "@/components/brand/motion";
import { formatCents } from "@/components/ui/format";
import { getLivePromotions } from "@/lib/services/public-site-data";

const dateFmt = new Intl.DateTimeFormat("es-EC", { day: "numeric", month: "long", timeZone: "America/Guayaquil" });

export async function Promotions() {
  const promos = await getLivePromotions();
  if (promos.length === 0) return null;
  return (
    <section
      id="promociones"
      aria-labelledby="titulo-promos"
      className="bg-primary text-on-primary"
    >
      <div className="mx-auto max-w-6xl px-4 py-14 md:py-16">
        <h2 id="titulo-promos" className="font-display text-3xl font-semibold sm:text-4xl">
          Promociones de hoy
        </h2>
        <ul className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {promos.map((p, i) => {
            const off = p.kind === "percent" ? `${p.value}% de descuento` : `${formatCents(p.value)} menos`;
            const target =
              p.scope === "product" ? p.productName : p.scope === "category" ? p.categoryName : "Todo el menú";
            return (
              <li key={p.id}>
                <Reveal delayMs={i * 70} className="h-full">
                  <article className="flex h-full flex-col overflow-hidden rounded-lg bg-surface text-ink shadow-3">
                    {p.imageUrl && (
                      <Image
                        src={p.imageUrl}
                        alt=""
                        width={640}
                        height={400}
                        sizes="(min-width: 1024px) 360px, (min-width: 768px) 45vw, 100vw"
                        className="aspect-[8/5] w-full object-cover"
                      />
                    )}
                    <div className="flex flex-1 flex-col gap-2 p-5">
                      <p className="w-fit rounded-pill bg-accent px-3 py-0.5 text-sm font-bold text-on-accent">
                        {off}
                      </p>
                      <h3 className="font-display text-2xl font-semibold">{p.name}</h3>
                      {target && <p className="font-semibold text-primary-text">{target}</p>}
                      {p.description && <p className="text-muted">{p.description}</p>}
                      {p.endsAt && (
                        <p className="mt-auto pt-2 text-sm text-muted">
                          Hasta el {dateFmt.format(new Date(p.endsAt))}
                        </p>
                      )}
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
