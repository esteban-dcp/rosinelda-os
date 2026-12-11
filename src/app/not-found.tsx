import Link from "next/link";
import { BrandMark } from "@/components/brand/brand-mark";
import { DripEdge } from "@/components/brand/drip";

export const metadata = { title: "Página no encontrada · La Rosinelda" };

/** Cono caído con la bola derritiéndose: el 404 también es de la casa. */
function MeltedCone() {
  return (
    <svg viewBox="20 74 230 92" aria-hidden className="vp-drip-once h-auto w-64 sm:w-80">
      <ellipse cx="130" cy="150" rx="110" ry="12" style={{ fill: "var(--ink)" }} opacity="0.08" />
      {/* charco */}
      <path d="M40 146 C40 128 80 124 120 128 C160 132 214 124 222 140 C228 152 190 156 130 156 C80 156 40 158 40 146 Z" fill="#f592b3" />
      <path className="dr" style={{ ["--d" as string]: 0 }} d="M96 128 Q100 128 100 134 L100 150 A6 6 0 0 1 88 150 L88 134 Q88 128 92 128 Z" fill="#f592b3" />
      {/* bola */}
      <path d="M110 128 C100 100 130 82 156 92 C182 102 186 124 172 134 Z" fill="#f592b3" />
      <ellipse cx="140" cy="102" rx="10" ry="6" fill="#fff" opacity="0.55" transform="rotate(-20 140 102)" />
      {/* cono tumbado */}
      <g transform="rotate(-62 150 118)">
        <path d="M128 118 L150 178 L172 118 Z" fill="#dba45c" />
        <path d="M136 128 L160 150 M144 120 L166 140 M164 128 L140 150 M156 120 L134 140" stroke="#b77c34" strokeWidth="2.5" strokeLinecap="round" />
        <rect x="124" y="112" width="52" height="10" rx="5" fill="#b77c34" />
      </g>
      <circle cx="74" cy="132" r="5" style={{ fill: "var(--brand-2)" }} />
      <rect x="196" y="130" width="10" height="4" rx="2" style={{ fill: "var(--brand-3)" }} transform="rotate(30 201 132)" />
    </svg>
  );
}

export default function NotFound() {
  return (
    <main className="relative flex flex-1 flex-col items-center justify-center gap-5 overflow-hidden bg-surface-2 px-4 pb-20 pt-28 text-center">
      <DripEdge color="var(--primary-strong)" className="absolute inset-x-0 top-0" />
      <Link href="/" aria-label="La Rosinelda, inicio" className="press grid size-28 place-items-center rounded-full bg-plate p-2 shadow-lift ring-4 ring-brand-3">
        <BrandMark size={96} alt="" className="h-full w-auto" />
      </Link>
      <p className="font-display text-8xl font-extrabold italic leading-none tracking-[-0.04em] text-primary-text" data-num>
        404
      </p>
      <MeltedCone />
      <h1 className="text-balance font-display text-4xl font-extrabold tracking-[-0.03em]">Este sabor se nos acabó</h1>
      <p className="max-w-md text-lg text-muted">
        La página que buscas no existe o se derritió en el camino. Volvamos al mostrador.
      </p>
      <Link
        href="/"
        className="press inline-flex min-h-14 items-center rounded-pill bg-primary px-7 text-lg font-semibold text-on-primary shadow-lift hover:brightness-110"
      >
        Volver al inicio
      </Link>
    </main>
  );
}
