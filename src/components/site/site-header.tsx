import Link from "next/link";
import { BrandMark } from "@/components/brand/brand-mark";

const NAV = [
  { href: "/#nosotros", label: "Nosotros" },
  { href: "/#menu", label: "Menú" },
  { href: "/#galeria", label: "Galería" },
  { href: "/#visitanos", label: "Visítanos" },
];

const linkCls =
  "inline-flex min-h-11 items-center rounded-pill px-3 text-base font-semibold text-ink transition-colors hover:bg-surface-2 hover:text-primary-text";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-surface/90 backdrop-blur supports-[backdrop-filter]:bg-surface/80">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2">
        <Link href="/" className="flex items-center gap-3 rounded-md" aria-label="La Rosinelda, inicio">
          <BrandMark size={48} variant="mark" className="size-12 rounded-full" />
          <span className="hidden font-display text-xl font-semibold leading-none text-primary-text sm:block">
            La Rosinelda
          </span>
        </Link>
        <nav aria-label="Secciones" className="hidden md:block">
          <ul className="flex items-center gap-1">
            {NAV.map((n) => (
              <li key={n.href}>
                <Link href={n.href} className={linkCls}>
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <Link
          href="/login"
          className="inline-flex min-h-11 items-center rounded-md border border-line-strong px-4 text-base font-semibold text-ink transition hover:bg-surface-2 active:scale-[0.98]"
        >
          Acceso personal
        </Link>
      </div>
      <nav aria-label="Secciones (móvil)" className="border-t border-line md:hidden">
        <ul className="mx-auto flex max-w-6xl justify-between px-2">
          {NAV.map((n) => (
            <li key={n.href}>
              <Link href={n.href} className={linkCls + " px-2.5 text-[0.95rem]"}>
                {n.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
