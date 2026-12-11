import { cn } from "@/components/ui/cn";

/**
 * Ilustración de estados vacíos: una paila sin helado y su cuchara (mismo lenguaje que
 * ProductVisual). Los tonos de cobre son de objeto, no de marca; el resto sale de tokens.
 */
export function EmptyArt({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 120" aria-hidden focusable="false" className={cn("block h-auto w-36", className)}>
      <ellipse cx="80" cy="108" rx="54" ry="7" style={{ fill: "var(--ink)" }} opacity="0.08" />
      <circle cx="80" cy="60" r="50" style={{ fill: "var(--brand-1-soft)" }} />
      <g className="vp-empty-spoon">
        <path d="M104 18 L86 62" strokeWidth="6" strokeLinecap="round" style={{ stroke: "var(--line-strong)" }} />
        <ellipse cx="108" cy="13" rx="8" ry="11" transform="rotate(22 108 13)" style={{ fill: "var(--line-strong)" }} />
      </g>
      <ellipse cx="34" cy="70" rx="8" ry="4.5" fill="#9c5527" />
      <ellipse cx="126" cy="70" rx="8" ry="4.5" fill="#9c5527" />
      <path d="M36 68 H124 C121 92 105 104 80 104 C55 104 39 92 36 68 Z" fill="#c97a42" />
      <path d="M44 76 C48 88 58 95 70 97" stroke="#e7a46f" strokeWidth="4" strokeLinecap="round" fill="none" />
      <rect x="30" y="62" width="100" height="9" rx="4.5" fill="#9c5527" />
      <ellipse cx="80" cy="66.5" rx="44" ry="3" fill="#7a3f1a" />
    </svg>
  );
}
