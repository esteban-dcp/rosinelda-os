import { DripEdge } from "@/components/brand/drip";
import { ProductVisual } from "@/components/product-visual";
import { getPublicMenu } from "@/lib/services/public-site-data";

/**
 * Cinta de sabores del día (categoría "sabor"). Avanza de lado con el desplazamiento
 * (CSS scroll-driven, .sd-marquee): no se mueve sola ni en bucle. Sin soporte o con
 * movimiento reducido queda quieta y se puede desplazar con el dedo.
 */
export async function FlavorRibbon() {
  const menu = await getPublicMenu();
  const flavors = menu.filter((c) => c.kind === "sabor").flatMap((c) => c.products.map((p) => p.name));
  return (
    <section aria-label="Sabores de helado de paila" className="relative bg-primary text-on-primary">
      {flavors.length > 0 && (
        <div
          // Desplazable con teclado (axe scrollable-region-focusable): recibe foco y se mueve con las flechas.
          tabIndex={0}
          role="region"
          aria-label="Lista de sabores (desplazable)"
          className="overflow-x-auto overflow-y-hidden py-5 [scrollbar-width:none] focus-visible:outline-3 focus-visible:-outline-offset-4 focus-visible:outline-focus sm:py-6"
        >
          <div className="sd-marquee flex w-max gap-3 pl-4 [--marquee-shift:-28%]">
            {[0, 1].map((copy) => (
              <ul key={copy} aria-hidden={copy === 1 || undefined} className="flex w-max gap-3">
                {flavors.map((name) => (
                  <li
                    key={name}
                    className="flex shrink-0 items-center gap-2 rounded-pill bg-on-primary/12 py-1.5 pl-1.5 pr-5 ring-1 ring-on-primary/25"
                  >
                    <span className="rounded-full bg-surface p-0.5">
                      <ProductVisual name={name} categoryKind="sabor" className="size-11" />
                    </span>
                    <span className="font-display text-xl font-bold italic">{name}</span>
                  </li>
                ))}
              </ul>
            ))}
          </div>
        </div>
      )}
      <DripEdge color="var(--primary-strong)" className="absolute inset-x-0 top-full z-10" />
    </section>
  );
}
