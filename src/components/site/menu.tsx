import Image from "next/image";
import { Reveal } from "@/components/brand/motion";
import { ProductVisual } from "@/components/product-visual";
import { EmptyState } from "@/components/ui/feedback";
import { getIceCreamOfTheDayName, getPublicMenu } from "@/lib/services/public-site-data";
import type { PublicCategory, PublicProduct } from "@/lib/services/public-site";
import { productAlt } from "@/lib/site-media";
import { MenuFilter } from "./menu-filter";
import { Price } from "./price";

const slug = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

/** Etiqueta de precio pegada sobre la foto: al pasar el cursor "salta" y se endereza. */
function PriceTag({ cents }: { cents: number }) {
  return (
    <span className="absolute bottom-3 right-3 inline-flex -rotate-6 items-center rounded-[0.9rem] bg-surface px-3 py-2 text-2xl text-primary-text shadow-lift transition-transform duration-[var(--dur-3)] ease-[var(--e-bouncy)] group-hover:-translate-y-1.5 group-hover:rotate-0 group-hover:scale-110 motion-reduce:transition-none">
      <Price cents={cents} />
    </span>
  );
}

/** Categorías con fotos: la primera es protagonista; el resto alterna alturas para romper la cuadrícula. */
function PhotoGrid({ items }: { items: PublicProduct[] }) {
  return (
    <ul className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((p, i) => (
        <li key={p.id} className={i === 0 ? "sm:col-span-2" : i % 3 === 0 ? "lg:translate-y-6" : undefined}>
          <Reveal delayMs={(i % 3) * 70} className="h-full">
            <article className="group flex h-full flex-col">
              <div className="relative overflow-hidden rounded-[1.75rem] bg-surface-2 shadow-2 transition-shadow duration-[var(--dur-3)] group-hover:shadow-lift">
                {p.imageUrl ? (
                  <Image
                    src={p.imageUrl}
                    alt={productAlt(p.name)}
                    width={800}
                    height={600}
                    sizes={
                      i === 0
                        ? "(min-width: 1024px) 760px, (min-width: 640px) 90vw, 135vw"
                        : "(min-width: 1024px) 480px, (min-width: 640px) 60vw, 135vw"
                    }
                    quality={85}
                    className={`w-full object-cover transition-transform duration-[var(--dur-4)] ease-[var(--e-out)] group-hover:scale-[1.06] motion-reduce:transition-none ${
                      i === 0 ? "aspect-[4/3] sm:aspect-[16/9]" : "aspect-[4/3]"
                    }`}
                  />
                ) : (
                  <div className="flex aspect-[4/3] items-center justify-center bg-brand-1-soft">
                    <ProductVisual name={p.name} className="size-40" />
                  </div>
                )}
                <PriceTag cents={p.priceCents} />
              </div>
              <h4 className={`mt-4 font-display font-bold leading-tight tracking-[-0.02em] ${i === 0 ? "text-3xl" : "text-2xl"}`}>
                {p.name}
              </h4>
              {p.description && <p className="mt-1 max-w-[52ch] text-muted">{p.description}</p>}
            </article>
          </Reveal>
        </li>
      ))}
    </ul>
  );
}

/** Categorías sin fotos: carta tipográfica con ilustración del sabor y puntos guía hasta el precio. */
function MenuList({ items, kind }: { items: PublicProduct[]; kind: string }) {
  return (
    <ul className="grid gap-x-12 gap-y-2 md:grid-cols-2">
      {items.map((p) => (
        <li key={p.id} className="group -mx-2 flex items-center gap-4 rounded-[1.25rem] px-2 py-2 transition-colors duration-[var(--dur-2)] hover:bg-surface-2">
          <ProductVisual
            name={p.name}
            categoryKind={kind}
            className="size-16 shrink-0 transition-transform duration-[var(--dur-3)] ease-[var(--e-bouncy)] group-hover:-rotate-6 group-hover:scale-110 motion-reduce:transition-none"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2">
              <h4 className="font-display text-xl font-bold leading-tight">{p.name}</h4>
              <span aria-hidden className="mb-1 min-w-4 flex-1 border-b-2 border-dotted border-line-strong/70" />
              <Price
                cents={p.priceCents}
                className="text-xl text-primary-text transition-transform duration-[var(--dur-3)] ease-[var(--e-bouncy)] group-hover:-translate-y-1 motion-reduce:transition-none"
              />
            </div>
            {p.description && <p className="text-muted">{p.description}</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** "Helado del día": el sabor más pedido de la semana, destacado al inicio de su categoría. */
function DayFlavor({ p, kind }: { p: PublicProduct; kind: string }) {
  return (
    <article
      aria-labelledby={`dia-${p.id}`}
      className="relative mb-8 grid items-center gap-4 overflow-hidden rounded-[2rem] bg-surface-2 p-5 shadow-2 ring-2 ring-brand-3 sm:grid-cols-[auto_1fr_auto] sm:gap-6 sm:p-6"
    >
      <span aria-hidden className="absolute -right-12 -top-12 size-44 rounded-full bg-brand-3/60 sm:-bottom-12 sm:-left-12 sm:right-auto sm:top-auto" />
      <ProductVisual name={p.name} categoryKind={kind} className="relative size-28 justify-self-center sm:size-32" />
      <div className="relative min-w-0">
        <p className="inline-flex items-center gap-2 rounded-pill bg-accent px-3 py-1 text-sm font-bold text-on-accent">
          <span aria-hidden className="size-2 rounded-full bg-on-accent" />
          Helado del día
        </p>
        {/* Párrafo (no h4): el sabor sigue teniendo un solo encabezado en la carta, más abajo. */}
        <p id={`dia-${p.id}`} className="mt-2 font-display text-3xl font-extrabold leading-tight tracking-[-0.02em] sm:text-4xl">
          {p.name}
        </p>
        <p className="mt-1 max-w-[52ch] text-muted">{p.description || "El sabor que más se ha pedido esta semana en el mostrador."}</p>
      </div>
      <Price cents={p.priceCents} className="relative text-4xl text-primary-text sm:justify-self-end" />
    </article>
  );
}

function Category({ c, dayFlavor }: { c: PublicCategory; dayFlavor?: string | null }) {
  const featured = c.kind === "sabor" && dayFlavor ? (c.products.find((p) => p.name === dayFlavor) ?? null) : null;
  const withPhoto = c.products.filter((p) => p.imageUrl).length;
  const photoLayout = withPhoto * 2 >= c.products.length;
  return (
    <section id={`cat-${slug(c.name)}`} aria-labelledby={`h-${slug(c.name)}`} className="pt-14">
      <h3 id={`h-${slug(c.name)}`} className="mb-7 flex items-center gap-4 font-display text-3xl font-extrabold tracking-[-0.02em] sm:text-4xl">
        {c.products[0] && <ProductVisual name={c.products[0].name} categoryKind={c.kind} className="size-12 shrink-0" />}
        {c.name}
        <span aria-hidden className="text-base font-normal text-muted" data-num>
          {c.products.length}
        </span>
      </h3>
      {featured && <DayFlavor p={featured} kind={c.kind} />}
      {photoLayout ? <PhotoGrid items={c.products} /> : <MenuList items={c.products} kind={c.kind} />}
    </section>
  );
}

export async function Menu() {
  const [menu, dayFlavor] = await Promise.all([getPublicMenu(), getIceCreamOfTheDayName().catch(() => null)]);
  return (
    <section id="menu" aria-labelledby="titulo-menu" className="mx-auto max-w-6xl px-4 py-16 md:py-24">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 id="titulo-menu" className="font-display text-5xl font-extrabold tracking-[-0.035em] sm:text-6xl">
          La <span className="italic text-primary-text">carta</span>
        </h2>
        <p className="text-muted">Precios sin IVA.</p>
      </div>
      {menu.length === 0 ? (
        <EmptyState className="mt-8" title="Estamos preparando el menú" description="Vuelve muy pronto." />
      ) : (
        <MenuFilter tabs={menu.map((c) => ({ id: c.id, name: c.name, panel: <Category c={c} dayFlavor={dayFlavor} /> }))} />
      )}
    </section>
  );
}
