import { getPublicSettings } from "@/lib/services/public-site-data";
import { facebookUrl, instagramUrl, mapsUrl, telHref } from "@/lib/site-links";
import { Skeleton } from "@/components/ui/skeleton";
import { FacebookIcon, InstagramIcon, MailIcon, PhoneIcon, PinIcon } from "./icons";

export function FooterFallback() {
  return (
    <footer className="bg-surface-2">
      <div className="mx-auto max-w-6xl space-y-3 px-4 py-10">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="w-72" />
        <Skeleton className="w-56" />
      </div>
    </footer>
  );
}

const a = "inline-flex min-h-11 items-center gap-2 rounded-md hover:text-primary-text hover:underline underline-offset-4";

export async function SiteFooter() {
  const s = await getPublicSettings();
  const ig = instagramUrl(s.instagram);
  const fb = facebookUrl(s.facebook);
  return (
    <footer className="border-t border-line bg-surface-2">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 md:grid-cols-[1.2fr_1fr_1fr]">
        <div>
          <p className="font-display text-2xl font-semibold text-primary-text">{s.businessName}</p>
          <p className="mt-2 max-w-xs text-muted">Helado de paila y sabor artesanal en Ibarra desde {s.since}.</p>
        </div>
        <address className="space-y-1 not-italic">
          <p className="font-semibold">Contacto</p>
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
            <a className={a} href={`mailto:${s.email}`}>
              <MailIcon className="shrink-0" />
              {s.email}
            </a>
          )}
        </address>
        <div>
          <p className="font-semibold">Síguenos</p>
          <ul className="mt-1 space-y-1">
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
      </div>
      <div className="border-t border-line py-4 text-center text-sm text-muted">
        Hecho para VibeThon 2026 · © {s.businessName}
      </div>
    </footer>
  );
}
