import Link from "next/link";
import { WaveEdge } from "@/components/brand/drip";
import { BrandMark } from "@/components/brand/brand-mark";
import { getPublicSettings } from "@/lib/services/public-site-data";
import { facebookUrl, instagramUrl, mapsUrl, telHref } from "@/lib/site-links";
import { Skeleton } from "@/components/ui/skeleton";
import { InstallAppButton } from "@/components/pwa/install-app-button";
import { FacebookIcon, InstagramIcon, MailIcon, PhoneIcon, PinIcon } from "./icons";

export function FooterFallback() {
  return (
    <footer className="bg-cocoa">
      <div className="mx-auto max-w-6xl space-y-3 px-4 py-14">
        <Skeleton className="h-8 w-64 opacity-30" />
        <Skeleton className="w-72 opacity-30" />
      </div>
    </footer>
  );
}

const a =
  "inline-flex min-h-11 items-center gap-2.5 rounded-md text-on-cocoa transition-colors duration-[var(--dur-1)] hover:text-accent";

export async function SiteFooter() {
  const s = await getPublicSettings();
  const ig = instagramUrl(s.instagram);
  const fb = facebookUrl(s.facebook);
  return (
    <footer className="relative mt-10 text-on-cocoa">
      <WaveEdge color="var(--cocoa)" className="-mb-px" />
      <div className="bg-cocoa">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 pb-10 pt-8 md:grid-cols-[1.4fr_1fr_1fr] md:pt-10">
          <div>
            <p className="max-w-md text-balance font-display text-4xl font-extrabold leading-[1.02] tracking-[-0.03em] sm:text-5xl">
              ¿Se te antojó? <span className="italic text-accent">Pasa por uno.</span>
            </p>
            <p className="mt-4 max-w-sm text-on-cocoa-muted">
              {s.businessName}: helado de paila y sabor artesanal en Ibarra desde {s.since}.
            </p>
            <Link
              href="/#menu"
              className="press mt-6 inline-flex min-h-12 items-center rounded-pill bg-accent px-6 font-semibold text-on-accent hover:brightness-105"
            >
              Ver la carta
            </Link>
            <InstallAppButton tone="cocoa" className="ml-3 mt-6 inline-flex min-h-12 rounded-pill align-top" hintClassName="right-0 bottom-full mb-2 sm:left-0 sm:right-auto" />
          </div>
          <address className="space-y-1 not-italic">
            <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-on-cocoa-muted">Contacto</p>
            {s.address && (
              <a className={a} href={mapsUrl(s.address)} target="_blank" rel="noopener noreferrer">
                <PinIcon className="shrink-0" />
                <span>{s.address}</span>
              </a>
            )}
            {s.phone && (
              <a className={a} href={telHref(s.phone)}>
                <PhoneIcon className="shrink-0" />
                {s.phone}
              </a>
            )}
            {s.email && (
              <a className={a + " break-all"} href={`mailto:${s.email}`}>
                <MailIcon className="shrink-0" />
                {s.email}
              </a>
            )}
          </address>
          <div className="flex items-start justify-between gap-6 md:flex-col">
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-on-cocoa-muted">Síguenos</p>
              <ul className="space-y-1">
                {ig && (
                  <li>
                    <a className={a} href={ig} target="_blank" rel="noopener noreferrer">
                      <InstagramIcon /> Instagram<span className="sr-only"> (se abre en otra pestaña)</span>
                    </a>
                  </li>
                )}
                {fb && (
                  <li>
                    <a className={a} href={fb} target="_blank" rel="noopener noreferrer">
                      <FacebookIcon /> Facebook<span className="sr-only"> (se abre en otra pestaña)</span>
                    </a>
                  </li>
                )}
              </ul>
            </div>
            <span className="grid size-32 shrink-0 place-items-center rounded-full bg-plate p-2.5 shadow-lift ring-4 ring-brand-2">
              <BrandMark size={104} className="h-full w-auto" />
            </span>
          </div>
        </div>
        <div className="border-t border-on-cocoa/15 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-center text-sm text-on-cocoa-muted">
          Hecho para VibeThon 2026 · © {s.businessName}
        </div>
      </div>
    </footer>
  );
}
