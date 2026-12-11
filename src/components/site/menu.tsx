import Image from "next/image";
import { Reveal } from "@/components/brand/motion";
import { formatCents } from "@/components/ui/format";
import { EmptyState } from "@/components/ui/feedback";
import { getPublicMenu } from "@/lib/services/public-site-data";
import type { PublicCategory, PublicProduct } from "@/lib/services/public-site";
import { productAlt } from "@/lib/site-media";

const slug = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

function Price({ cents }: { cents: number }) {
  return <span className="font-display text-xl font-semibold text-primary-text">{formatCents(cents)}</span>;
}

/** Categorías con fotos: tarjetas con foto protagonista; el primero destaca. */
function PhotoGrid({ items }: { items: PublicProduct[] }) {
  return (
    <ul className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((p, i) => (
        <li key={p.id} className={i === 0 ? "sm:col-span-2 lg:col-span-2 lg:row-span-1" : undefined}>
          <Reveal delayMs={(i % 3) * 70}>
            <article className="group">
              <div className="overflow-hidden rounded-lg bg-surface-2 shadow-2">
                {p.imageUrl ? (
                  <Image
                    src={p.imageUrl}
                    alt={productAlt(p.name)}
                    width={800}
                    height={600}
                    sizes={
                      i === 0
                        ? "(min-width: 1024px) 760px, (min-width: 640px) 90vw, 100vw"
                        : "(min-width: 1024px) 360px, (min-width: 640px) 45vw, 100vw"
                    }
                    className={`w-full object-cover transition-transform duration-500 motion-reduce:transition-none group-hover:scale-[1.03] ${
                      i === 0 ? "aspect-[4/3] sm:aspect-[16/9]" : "aspect-[4/3]"
                    }`}
                  />
                ) : (
                  <div className="aspect-[4/3] bg-surface-2" aria-hidden />
                )}
              </div>
              <div className="mt-3 flex items-baseline justify-between gap-4">
                <h4 className="font-display text-xl font-semibold">{p.name}</h4>
                <Price cents={p.priceCents} />
              </div>
              {p.description && <p className="mt-1 text-muted">{p.description}</p>}
            </article>
          </Reveal>
        </li>
      ))}
    </ul>
  );
}

/** Categorías sin fotos: carta tipográfica con puntos guía hacia el precio. */
function MenuList({ items }: { items: PublicProduct[] }) {
  return (
    <ul className="grid gap-x-12 gap-y-5 md:grid-cols-2">
      {items.map((p) => (
        <li key={p.id}>
          <div className="flex items-baseline gap-2">
            <h4 className="font-display text-lg font-semibold">{p.name}</h4>
            <span aria-hidden className="flex-1 translate-y-[-0.2em] border-b-2 border-dotted border-line-strong" />
            <Price cents={p.priceCents} />
          </div>
          {p.description && <p className="text-muted">{p.description}</p>}
        </li>
      ))}
    </ul>
  );
}

function Category({ c }: { c: PublicCategory }) {
  const withPhoto = c.products.filter((p) => p.imageUrl).length;
  const photoLayout = withPhoto * 2 >= c.products.length;
  return (
    <section id={`cat-${slug(c.name)}`} aria-labelledby={`h-${slug(c.name)}`} className="pt-12">
      <h3 id={`h-${slug(c.name)}`} className="mb-6 flex items-center gap-4 font-display text-2xl font-semibold sm:text-3xl">
        {c.name}
        <span aria-hidden className="h-0.5 flex-1 rounded bg-brand-2" />
      </h3>
      {photoLayout ? <PhotoGrid items={c.products} /> : <MenuList items={c.products} />}
    </section>
  );
}

export async function Menu() {
  const menu = await getPublicMenu();
  return (
    <section id="menu" aria-labelledby="titulo-menu" className="mx-auto max-w-6xl px-4 py-14 md:py-20">
      <p className="font-semibold uppercase tracking-widest text-primary-text">Menú</p>
      <h2 id="titulo-menu" className="mt-2 font-display text-3xl font-semibold sm:text-4xl">
        Lo que servimos
      </h2>
      <p className="mt-2 text-muted">Precios sin IVA.</p>
      {menu.length === 0 ? (
        <EmptyState className="mt-8" title="Estamos preparando el menú" description="Vuelve muy pronto." />
      ) : (
        <>
          <nav
            aria-label="Categorías del menú"
            className="sticky top-[6.1rem] z-30 -mx-4 mt-6 border-y border-line bg-surface/95 px-4 backdrop-blur md:top-[4.1rem]"
          >
            <ul className="flex gap-2 overflow-x-auto py-2">
              {menu.map((c) => (
                <li key={c.id} className="shrink-0">
                  <a
                    href={`#cat-${slug(c.name)}`}
                    className="inline-flex min-h-11 items-center rounded-pill border border-line-strong px-4 font-semibold transition hover:bg-surface-2 hover:text-primary-text"
                  >
                    {c.name}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          {menu.map((c) => (
            <Category key={c.id} c={c} />
          ))}
        </>
      )}
    </section>
  );
}
