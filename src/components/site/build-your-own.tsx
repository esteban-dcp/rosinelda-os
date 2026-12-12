import { WaveEdge } from "@/components/brand/drip";
import { builderCatalog, canBuild, categoriesFromMenu } from "@/app/panel/pos/builder-core";
import { getPublicMenu } from "@/lib/services/public-site-data";
import { IceCreamBuilder } from "./ice-cream-builder";

/**
 * "Arma tu helado" (#arma-tu-helado): el mismo armador del POS sobre la carta pública (nombres y
 * precios sin IVA de la BD). Solo muestra el precio: no hay carrito, pago ni escritura.
 * Si la carta no tiene recipientes y sabores activos, la sección no aparece.
 */
export async function BuildYourOwn() {
  const categories = categoriesFromMenu(await getPublicMenu());
  if (!canBuild(builderCatalog(categories))) return null;
  return (
    <section id="arma-tu-helado" aria-labelledby="titulo-arma" className="relative scroll-mt-24 bg-brand-2-soft">
      <WaveEdge color="var(--brand-2-soft)" className="absolute inset-x-0 bottom-full -mb-px" />
      <div className="mx-auto max-w-6xl px-4 py-16 md:py-24">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 id="titulo-arma" className="font-display text-5xl font-extrabold tracking-[-0.035em] sm:text-6xl">
            Arma tu <span className="italic text-primary-text">helado</span>
          </h2>
          <p className="max-w-sm text-muted">Elige recipiente, sabores y toppings: te decimos cuánto cuesta antes de venir.</p>
        </div>
        <IceCreamBuilder categories={categories} />
      </div>
    </section>
  );
}
