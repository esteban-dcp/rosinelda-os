import { Reveal } from "@/components/brand/motion";
import { getPublicSettings } from "@/lib/services/public-site-data";
import { facebookUrl, instagramUrl, mapsUrl, osmEmbedUrl, osmLargeUrl, telHref } from "@/lib/site-links";
import { ClockIcon, FacebookIcon, InstagramIcon, MailIcon, PhoneIcon, PinIcon } from "./icons";

const link = "inline-flex min-h-11 items-center gap-3 rounded-md hover:text-primary-text hover:underline underline-offset-4";

export async function Visit() {
  const s = await getPublicSettings();
  const ig = instagramUrl(s.instagram);
  const fb = facebookUrl(s.facebook);
  return (
    <section id="visitanos" aria-labelledby="titulo-visitanos" className="mx-auto max-w-6xl px-4 py-14 md:py-20">
      <div className="grid gap-10 lg:grid-cols-[5fr_6fr]">
        <Reveal>
          <p className="font-semibold uppercase tracking-widest text-primary-text">Visítanos</p>
          <h2 id="titulo-visitanos" className="mt-2 font-display text-3xl font-semibold sm:text-4xl">
            Te esperamos en Ibarra
          </h2>
          <ul className="mt-6 space-y-1 text-lg">
            {s.address && (
              <li className="flex items-start gap-3 py-2">
                <PinIcon className="mt-1 shrink-0 text-primary-text" />
                <span>{s.address}</span>
              </li>
            )}
            {s.hours && (
              <li className="flex items-start gap-3 py-2">
                <ClockIcon className="mt-1 shrink-0 text-primary-text" />
                <span>
                  <span className="sr-only">Horario: </span>
                  {s.hours}
                </span>
              </li>
            )}
            {s.phone && (
              <li>
                <a className={link} href={telHref(s.phone)}>
                  <PhoneIcon className="shrink-0 text-primary-text" />
                  {s.phone}
                </a>
              </li>
            )}
            {s.email && (
              <li>
                <a className={link} href={`mailto:${s.email}`}>
                  <MailIcon className="shrink-0 text-primary-text" />
                  {s.email}
                </a>
              </li>
            )}
            {ig && (
              <li>
                <a className={link} href={ig} target="_blank" rel="noopener noreferrer">
                  <InstagramIcon className="shrink-0 text-primary-text" />
                  Instagram<span className="sr-only"> (se abre en otra pestaña)</span>
                </a>
              </li>
            )}
            {fb && (
              <li>
                <a className={link} href={fb} target="_blank" rel="noopener noreferrer">
                  <FacebookIcon className="shrink-0 text-primary-text" />
                  Facebook<span className="sr-only"> (se abre en otra pestaña)</span>
                </a>
              </li>
            )}
          </ul>
          {s.address && (
            <a
              href={mapsUrl(s.address)}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-6 inline-flex min-h-14 items-center rounded-md bg-primary px-6 text-lg font-semibold text-on-primary shadow-2 transition hover:brightness-110 active:scale-[0.98]"
            >
              Cómo llegar<span className="sr-only"> (abre Google Maps en otra pestaña)</span>
            </a>
          )}
        </Reveal>
        <Reveal delayMs={100}>
          <div className="overflow-hidden rounded-lg border border-line shadow-2">
            <iframe
              title="Mapa de la ubicación de La Rosinelda en Ibarra"
              src={osmEmbedUrl()}
              loading="lazy"
              referrerPolicy="no-referrer"
              className="block h-80 w-full md:h-[26rem]"
            />
          </div>
          <a
            href={osmLargeUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-flex min-h-11 items-center text-primary-text underline underline-offset-4"
          >
            Ver mapa más grande<span className="sr-only"> (otra pestaña)</span>
          </a>
        </Reveal>
      </div>
    </section>
  );
}
