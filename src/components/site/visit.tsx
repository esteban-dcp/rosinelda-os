import { BrandMark } from "@/components/brand/brand-mark";
import { Reveal } from "@/components/brand/motion";
import { getPublicSettings } from "@/lib/services/public-site-data";
import { facebookUrl, instagramUrl, mapsUrl, osmLargeUrl, telHref } from "@/lib/site-links";
import { ArrowIcon, ClockIcon, FacebookIcon, InstagramIcon, MailIcon, PhoneIcon, PinIcon } from "./icons";
import { OpenStatus } from "./open-status";

const link =
  "group inline-flex min-h-11 items-center gap-3 rounded-md text-lg transition-colors duration-[var(--dur-1)] hover:text-primary-text";

/** "Bartolomé García 345 y Av. Teodoro Gómez de la Torre" → las dos calles de la esquina (o nada). */
function corner(address: string): [string, string] | null {
  const parts = address.split(/\s+y\s+/i).map((p) => p.replace(/\s*[,#]?\s*\d+[\w-]*\s*$/, "").replace(/,.*$/, "").trim());
  return parts.length === 2 && parts.every((p) => p.length > 2) ? [parts[0]!, parts[1]!] : null;
}

/** Mapa ilustrado (sin terceros): manzanas, las dos calles de la esquina y el pin con el logo. */
function StylizedMap({ address }: { address: string }) {
  const streets = corner(address);
  return (
    <a
      href={mapsUrl(address)}
      target="_blank"
      rel="noopener noreferrer"
      className="group relative block overflow-hidden rounded-[2rem] bg-brand-2-soft shadow-lift ring-1 ring-line"
    >
      <span className="sr-only">Abrir la ubicación en Google Maps (otra pestaña): {address}</span>
      <svg viewBox="0 0 560 400" aria-hidden className="block h-auto w-full transition-transform duration-[var(--dur-4)] ease-[var(--e-out)] group-hover:scale-[1.04] motion-reduce:transition-none">
        <rect width="560" height="400" style={{ fill: "var(--brand-2-soft)" }} />
        {/* manzanas */}
        {[0, 1, 2, 3].flatMap((r) =>
          [0, 1, 2, 3, 4].map((c) => (
            <rect
              key={`${r}-${c}`}
              x={-30 + c * 130}
              y={-20 + r * 112}
              width="104"
              height="86"
              rx="14"
              style={{ fill: (r + c) % 4 === 1 ? "var(--brand-3-soft)" : "var(--surface)" }}
              opacity={(r + c) % 4 === 1 ? 1 : 0.85}
            />
          )),
        )}
        {/* parque */}
        <rect x="360" y="204" width="104" height="86" rx="14" style={{ fill: "color-mix(in srgb, var(--success-fg) 22%, var(--surface))" }} />
        {[[385, 230], [420, 250], [440, 228], [398, 266]].map(([x, y]) => (
          <circle key={`${x}`} cx={x} cy={y} r="9" style={{ fill: "color-mix(in srgb, var(--success-fg) 45%, var(--surface))" }} />
        ))}
        {/* avenida y calle de la esquina */}
        <path d="M-10 179 H570" strokeWidth="22" style={{ stroke: "var(--surface)" }} />
        <path d="M-10 179 H570" strokeWidth="2" strokeDasharray="12 10" style={{ stroke: "var(--brand-3)" }} />
        <path d="M230 -10 V410" strokeWidth="16" style={{ stroke: "var(--surface)" }} />
        {streets && (
          <g className="font-sans" style={{ fill: "var(--ink-muted)", fontSize: 13, fontWeight: 700, letterSpacing: "0.06em" }}>
            <text x="300" y="172">{streets[1].toUpperCase()}</text>
            <text x="222" y="380" transform="rotate(-90 222 380)">{streets[0].toUpperCase()}</text>
          </g>
        )}
      </svg>
      {/* pin con el logo: rebota un poco al pasar el cursor */}
      <span className="absolute left-[41%] top-[45%] flex -translate-x-1/2 -translate-y-full flex-col items-center transition-transform duration-[var(--dur-3)] ease-[var(--e-bouncy)] group-hover:-translate-y-[110%] motion-reduce:transition-none">
        <span className="rounded-full bg-primary p-1 shadow-lift">
          <span className="grid size-14 place-items-center rounded-full bg-plate">
            <BrandMark size={40} variant="mark" alt="" className="h-10 w-auto" />
          </span>
        </span>
        <span aria-hidden className="-mt-1 size-0 border-x-[10px] border-t-[14px] border-x-transparent border-t-primary" />
      </span>
      <span className="absolute bottom-4 right-4 inline-flex min-h-11 items-center gap-2 rounded-pill bg-surface px-4 font-semibold text-ink shadow-2">
        Abrir en Maps <ArrowIcon className="transition-transform duration-[var(--dur-2)] group-hover:translate-x-0.5" />
      </span>
    </a>
  );
}

export async function Visit() {
  const s = await getPublicSettings();
  const ig = instagramUrl(s.instagram);
  const fb = facebookUrl(s.facebook);
  return (
    <section id="visitanos" aria-labelledby="titulo-visitanos" className="mx-auto max-w-6xl px-4 py-16 md:py-24">
      <div className="grid items-center gap-12 lg:grid-cols-[5fr_6fr]">
        <Reveal>
          <h2 id="titulo-visitanos" className="font-display text-4xl font-extrabold leading-[1.02] tracking-[-0.03em] sm:text-5xl">
            Te esperamos en <span className="italic text-primary-text">Ibarra</span>
          </h2>
          {s.address && (
            <p className="mt-5 flex items-start gap-3 text-lg">
              <PinIcon className="mt-1 shrink-0 text-primary-text" />
              <span>{s.address}</span>
            </p>
          )}
          {s.hours && (
            <div className="mt-6 rounded-[1.5rem] bg-surface-2 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="flex items-center gap-2 font-semibold">
                  <ClockIcon className="text-primary-text" />
                  Horario
                </p>
                <OpenStatus hours={s.hours} className="bg-surface" />
              </div>
              <p className="mt-2 font-display text-2xl font-bold" data-num>
                {s.hours}
              </p>
            </div>
          )}
          <ul className="mt-5 grid gap-x-6 sm:grid-cols-2">
            {s.phone && (
              <li>
                <a className={link} href={telHref(s.phone)}>
                  <PhoneIcon className="shrink-0 text-primary-text" />
                  {s.phone}
                </a>
              </li>
            )}
            {s.email && (
              <li className="min-w-0 sm:col-span-2">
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
        </Reveal>
        <Reveal delayMs={100}>
          {s.address ? (
            <StylizedMap address={s.address} />
          ) : (
            <div className="aspect-[7/5] rounded-[2rem] bg-brand-2-soft" aria-hidden />
          )}
          <a
            href={osmLargeUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-flex min-h-11 items-center text-primary-text underline decoration-2 underline-offset-4"
          >
            Ver en OpenStreetMap<span className="sr-only"> (otra pestaña)</span>
          </a>
        </Reveal>
      </div>
    </section>
  );
}
