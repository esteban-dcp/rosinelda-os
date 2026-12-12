import Link from "next/link";
import { LogoReveal } from "@/components/brand/logo-reveal";
import { cn } from "@/components/ui/cn";

const NAV: { href: string; label: string; short?: string }[] = [
  { href: "/#nosotros", label: "Nosotros" },
  { href: "/#menu", label: "Carta" },
  { href: "/#arma-tu-helado", label: "Arma tu helado", short: "Arma" },
  { href: "/#galeria", label: "Antojos" },
  { href: "/#visitanos", label: "Visítanos" },
];

// Subrayado de crema que crece desde el centro al pasar el cursor (transform, no ancho).
const linkCls =
  "group relative inline-flex min-h-11 items-center px-3 text-base font-semibold text-ink transition-colors duration-[var(--dur-1)] hover:text-primary-text";
const underline =
  "pointer-events-none absolute inset-x-3 bottom-1.5 h-[3px] origin-center scale-x-0 rounded-pill bg-brand-1 transition-transform duration-[var(--dur-2)] ease-[var(--e-spring)] group-hover:scale-x-100 group-focus-visible:scale-x-100 motion-reduce:transition-none";

/**
 * Cabecera fija que se compacta al bajar: el fondo aparece y el logo se encoge
 * (CSS scroll-driven en motion.css; sin soporte, fondo sólido desde el principio).
 */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40">
      <div aria-hidden className="sd-header-bg absolute inset-0 border-b border-line bg-surface/90 shadow-1 backdrop-blur-md" />
      <div className="relative mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2">
        <Link href="/" className="press flex items-center gap-3 rounded-pill pr-2" aria-label="La Rosinelda, inicio">
          {/* VIBE-PACK: el emblema se vuelve a armar al pasar el cursor o tocarlo */}
          <span className="sd-header-logo inline-flex origin-left">
            <LogoReveal
              variant="emblem"
              playOnLoad={false}
              title=""
              className="size-14 items-center justify-center rounded-full bg-plate p-2 shadow-2 ring-2 ring-brand-3"
            />
          </span>
        </Link>
        <nav aria-label="Secciones" className="hidden md:block">
          <ul className="flex items-center gap-1">
            {NAV.map((n) => (
              <li key={n.href}>
                <Link href={n.href} className={linkCls}>
                  {n.label}
                  <span aria-hidden className={underline} />
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <Link
          href="/login"
          className="press inline-flex min-h-11 items-center rounded-pill border-2 border-ink/80 px-4 text-sm font-bold uppercase tracking-wider text-ink hover:bg-ink hover:text-surface"
        >
          Personal
        </Link>
      </div>
      <nav aria-label="Secciones (móvil)" className="relative md:hidden">
        <ul className="mx-auto flex max-w-6xl justify-between overflow-x-auto px-2 pb-1 [scrollbar-width:none]">
          {NAV.map((n) => (
            <li key={n.href}>
              <Link href={n.href} className={cn(linkCls, "px-2 text-sm min-[400px]:px-2.5 min-[400px]:text-[0.95rem]")} aria-label={n.short ? n.label : undefined}>
                {n.short ?? n.label}
                <span aria-hidden className={underline} />
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
