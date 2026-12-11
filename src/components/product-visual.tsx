import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import { productVisual, type Flavor, type ProductVisualSpec } from "./product-visual-data";

/**
 * Ilustración plana para productos sin foto: bolas de helado de paila con el color de su sabor,
 * conos, barquillos, siropes, grageas, vasos con pajilla… Mismo lenguaje en todas:
 * relleno plano + una sombra + un brillo, sin trazos. Decorativa (aria-hidden): el nombre
 * del producto ya está en el texto.
 */
export function ProductVisual({
  name,
  categoryKind,
  className,
}: {
  name: string;
  categoryKind?: string;
  className?: string;
}) {
  const spec = productVisual(name, categoryKind);
  return (
    <svg
      viewBox="0 0 120 120"
      aria-hidden
      focusable="false"
      data-visual={spec.kind}
      className={cn("block", className)}
    >
      <circle cx="60" cy="62" r="50" style={{ fill: `color-mix(in srgb, ${spec.flavor.shade} 30%, var(--surface))` }} />
      <ellipse cx="60" cy="106" rx="30" ry="4" fill="#2b1b24" opacity="0.1" />
      {draw(spec)}
    </svg>
  );
}

const COPPER = "#c97a42";
const COPPER_DARK = "#9c5527";
const GLASS = "#ffffff";

/** Puntos pseudoaleatorios estables (mismo dibujo en servidor y cliente). */
function dots(n: number, seed: number, box: [number, number, number, number]) {
  const out: [number, number][] = [];
  let s = seed;
  for (let i = 0; i < n; i++) {
    s = (s * 9301 + 49297) % 233280;
    const a = s / 233280;
    s = (s * 9301 + 49297) % 233280;
    const b = s / 233280;
    out.push([box[0] + a * box[2], box[1] + b * box[3]]);
  }
  return out;
}

/** Bola de helado con su "faldita" ondulada, centrada en cx y con la base en y. */
export function Scoop({ f, cx = 60, y = 64, r = 25, seed = 7 }: { f: Flavor; cx?: number; y?: number; r?: number; seed?: number }) {
  const bumps = 6;
  const w = (r * 2 + 2) / bumps;
  const left = cx - r - 1;
  let frill = "";
  for (let i = 0; i < bumps; i++) frill += ` q ${w / 2} ${r * 0.3} ${w} 0`;
  // Cúpula de derecha a izquierda por arriba; la faldita vuelve de izquierda a derecha.
  const dome = `M ${cx + r + 1} ${y} C ${cx + r + 1} ${y - r * 1.25} ${cx + r * 0.5} ${y - r * 1.45} ${cx} ${y - r * 1.45} C ${cx - r * 0.5} ${y - r * 1.45} ${left} ${y - r * 1.25} ${left} ${y}`;
  return (
    <g>
      <path d={`${dome}${frill} Z`} fill={f.base} />
      <path
        d={`M ${left + 3} ${y - 2} C ${cx - r * 0.4} ${y + 4} ${cx + r * 0.4} ${y + 4} ${cx + r - 2} ${y - 2} C ${cx + r * 0.3} ${y + 7} ${cx - r * 0.3} ${y + 7} ${left + 3} ${y - 2} Z`}
        fill={f.shade}
        opacity="0.9"
      />
      {f.ripple && (
        <path
          d={`M ${cx - r * 0.85} ${y - r * 0.55} C ${cx - r * 0.4} ${y - r * 1.05} ${cx} ${y - r * 0.1} ${cx + r * 0.35} ${y - r * 0.75} S ${cx + r * 0.8} ${y - r * 0.6} ${cx + r * 0.9} ${y - r * 0.9}`}
          stroke={f.ripple}
          strokeWidth={r * 0.2}
          strokeLinecap="round"
          fill="none"
        />
      )}
      {f.bits &&
        dots(7, seed, [cx - r * 0.7, y - r * 1.15, r * 1.4, r * 0.9]).map(([x, yy], i) => (
          <ellipse key={i} cx={x} cy={yy} rx="1.6" ry="1.1" fill={f.bits} opacity="0.75" transform={`rotate(${i * 37} ${x} ${yy})`} />
        ))}
      <ellipse cx={cx - r * 0.38} cy={y - r * 0.95} rx={r * 0.28} ry={r * 0.17} fill="#fff" opacity="0.55" transform={`rotate(-28 ${cx - r * 0.38} ${y - r * 0.95})`} />
    </g>
  );
}

/** Paila de cobre (el helado de paila se hace en ella). */
function Paila() {
  return (
    <g>
      <ellipse cx="25" cy="70" rx="6" ry="3.4" fill={COPPER_DARK} />
      <ellipse cx="95" cy="70" rx="6" ry="3.4" fill={COPPER_DARK} />
      <path d="M27 68 H93 C91 88 79 98 60 98 C41 98 29 88 27 68 Z" fill={COPPER} />
      <path d="M33 74 C36 86 45 92 54 93" stroke="#e7a46f" strokeWidth="3" strokeLinecap="round" fill="none" opacity="0.8" />
      <rect x="23" y="64" width="74" height="7" rx="3.5" fill={COPPER_DARK} />
    </g>
  );
}

function Bowl({ children }: { children?: ReactNode }) {
  return (
    <g>
      {children}
      <path d="M26 66 H94 C92 86 79 96 60 96 C41 96 28 86 26 66 Z" fill="#fffaf2" />
      <path d="M26 66 H94 C93.5 70 92.6 73 91.4 76 H28.6 C27.4 73 26.5 70 26 66 Z" style={{ fill: "var(--brand-2)" }} opacity="0.85" />
      <path d="M34 80 C38 88 46 92 54 93" stroke="#eadfca" strokeWidth="3" strokeLinecap="round" fill="none" />
    </g>
  );
}

export function Cone({ x = 0, y = 0, tilt = 0, f }: { x?: number; y?: number; tilt?: number; f: Flavor }) {
  const lines: ReactNode[] = [];
  for (const t of [0.2, 0.4, 0.6, 0.8]) {
    lines.push(<line key={`a${t}`} x1={42 + 36 * t} y1={58} x2={42 + 36 * t + 18 * (1 - t)} y2={58 + 46 * (1 - t)} />);
    lines.push(<line key={`b${t}`} x1={78 - 36 * t} y1={58} x2={78 - 36 * t - 18 * (1 - t)} y2={58 + 46 * (1 - t)} />);
  }
  return (
    <g transform={`translate(${x} ${y}) rotate(${tilt} 60 80)`}>
      <path d="M42 58 L60 104 L78 58 Z" fill={f.base} strokeLinejoin="round" />
      <g stroke={f.shade} strokeWidth="2" strokeLinecap="round">
        {lines}
      </g>
      <rect x="39" y="52" width="42" height="9" rx="4.5" fill={f.shade} />
      <rect x="41" y="53" width="38" height="4" rx="2" fill={f.base} opacity="0.7" />
    </g>
  );
}

function draw(spec: ProductVisualSpec): ReactNode {
  const f = spec.flavor;
  switch (spec.kind) {
    case "scoop":
      return (
        <>
          <Paila />
          <Scoop f={f} y={66} />
        </>
      );
    case "cone":
      return <Cone f={f} tilt={-8} />;
    case "cone-double":
      return (
        <>
          <Cone f={f} x={-12} y={2} tilt={-14} />
          <Cone f={f} x={12} y={-4} tilt={10} />
        </>
      );
    case "wafer":
      return (
        <g>
          {[
            { r: -24, x: -6 },
            { r: 18, x: 8 },
          ].map(({ r, x }) => (
            <g key={r} transform={`rotate(${r} 60 62) translate(${x} 0)`}>
              <rect x="52" y="18" width="16" height="84" rx="8" fill={f.base} />
              {[28, 40, 52, 64, 76, 88].map((yy) => (
                <path key={yy} d={`M53 ${yy} L67 ${yy - 6}`} stroke={f.shade} strokeWidth="2.4" strokeLinecap="round" />
              ))}
              <ellipse cx="60" cy="20" rx="8" ry="3" fill={f.shade} />
            </g>
          ))}
        </g>
      );
    case "syrup":
      return (
        <g>
          <rect x="52" y="14" width="16" height="10" rx="3" fill="#2b1b24" opacity="0.85" />
          <path d="M57 6 L63 6 L61.5 14 L58.5 14 Z" fill="#2b1b24" opacity="0.85" />
          <rect x="40" y="22" width="40" height="76" rx="14" fill={f.base} />
          <rect x="45" y="44" width="30" height="30" rx="6" fill="#fffaf2" />
          <path d="M53 59 C53 52 60 50 60 55 C60 50 67 52 67 59 C67 64 60 68 60 68 C60 68 53 64 53 59 Z" style={{ fill: "var(--brand-1)" }} />
          <path d="M40 34 C40 26 46 22 52 22 L80 22 C80 30 78 34 74 34 C70 34 70 40 66 40 C62 40 62 32 58 32 C54 32 54 44 49 44 C44 44 44 34 40 34 Z" fill={f.shade} />
          <rect x="45" y="80" width="5" height="12" rx="2.5" fill="#fff" opacity="0.4" />
        </g>
      );
    case "sprinkles": {
      const colors = ["#f48fb1", "#7dcbe3", "#fbd356", "#8bd17c", "#ffffff", "#c58bf0"];
      return (
        <Bowl>
          <path d="M30 66 C34 50 48 42 60 42 C72 42 86 50 90 66 Z" fill="#f3dcc0" />
          {dots(22, 11, [34, 46, 52, 18]).map(([x, y], i) => (
            <rect key={i} x={x} y={y} width="7" height="2.6" rx="1.3" fill={colors[i % colors.length]} transform={`rotate(${(i * 47) % 180} ${x + 3.5} ${y + 1.3})`} />
          ))}
        </Bowl>
      );
    }
    case "nuts":
      return (
        <Bowl>
          {dots(9, 5, [34, 44, 44, 16]).map(([x, y], i) => (
            <g key={i} transform={`rotate(${i * 40} ${x + 6} ${y + 6})`}>
              <path d={`M${x} ${y + 6} C${x} ${y} ${x + 12} ${y} ${x + 12} ${y + 6} C${x + 12} ${y + 12} ${x} ${y + 12} ${x} ${y + 6} Z`} fill={i % 2 ? f.base : f.shade} />
              <path d={`M${x + 6} ${y + 1.5} V${y + 10.5}`} stroke={f.bits} strokeWidth="1.3" />
            </g>
          ))}
        </Bowl>
      );
    case "cream":
      return (
        <Bowl>
          <path d="M30 68 C30 58 40 56 46 56 C44 46 54 42 60 42 C66 42 76 46 74 56 C80 56 90 58 90 68 Z" fill={f.base} />
          <path d="M46 56 C50 60 58 60 62 56 M58 44 C62 48 66 50 70 50" stroke="#d8c6a6" strokeWidth="2.5" strokeLinecap="round" fill="none" />
          <path d="M60 42 C58 36 62 30 66 30 C64 34 66 38 60 42 Z" fill={f.base} />
          <ellipse cx="50" cy="52" rx="5" ry="3" fill="#fff" />
        </Bowl>
      );
    case "fruit":
      return (
        <Bowl>
          {[
            [38, 52, "#e2384d"],
            [52, 46, "#f59f3a"],
            [66, 50, "#f3e0a0"],
            [78, 54, "#e2384d"],
            [46, 58, "#f3e0a0"],
            [60, 58, "#8bc34a"],
            [72, 60, "#f59f3a"],
          ].map(([x, y, c], i) => (
            <rect key={i} x={x as number} y={y as number} width="12" height="11" rx="3" fill={c as string} transform={`rotate(${i * 23 - 30} ${(x as number) + 6} ${(y as number) + 5})`} />
          ))}
        </Bowl>
      );
    case "glass":
      return (
        <g>
          <rect x="63" y="8" width="6" height="56" rx="3" transform="rotate(14 66 36)" style={{ fill: "var(--brand-1)" }} />
          <path d="M38 30 H82 L77 100 Q76.5 104 72 104 H48 Q43.5 104 43 100 Z" fill={GLASS} opacity="0.92" />
          <path d={spec.foam ? "M41 46 H79 L76.2 98 Q75.8 101 72 101 H48 Q44.2 101 43.8 98 Z" : "M41.5 42 H78.5 L76.2 98 Q75.8 101 72 101 H48 Q44.2 101 43.8 98 Z"} fill={f.base} />
          <path d="M43 60 L45 96" stroke={f.shade} strokeWidth="5" strokeLinecap="round" opacity="0.5" />
          {spec.ice &&
            [
              [48, 46, 12],
              [62, 52, -10],
              [54, 62, 20],
            ].map(([x, y, r]) => (
              <rect key={`${x}`} x={x} y={y} width="12" height="12" rx="3" fill="#fff" opacity="0.55" transform={`rotate(${r} ${x! + 6} ${y! + 6})`} />
            ))}
          {spec.foam && <path d="M38 34 C38 26 46 26 50 28 C54 22 66 22 70 28 C74 26 82 26 82 34 L80 48 H40 Z" fill="#fffaf2" />}
          <path d="M72 36 L68 96" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity="0.6" />
        </g>
      );
    case "coffee":
      return (
        <g>
          <path d="M46 26 C42 20 50 16 46 10 M60 24 C56 18 64 14 60 8 M74 26 C70 20 78 16 74 10" stroke="#c9b6a8" strokeWidth="3" strokeLinecap="round" fill="none" opacity="0.8" />
          <ellipse cx="60" cy="94" rx="40" ry="9" fill="#fffaf2" />
          <ellipse cx="60" cy="92" rx="30" ry="5" fill="#eadfca" />
          <path d="M84 50 C98 50 98 74 82 74" stroke="#fffaf2" strokeWidth="7" fill="none" />
          <path d="M34 38 H86 C86 66 78 90 60 90 C42 90 34 66 34 38 Z" fill="#fffaf2" />
          <path d="M35.2 52 H84.8 C84.5 55 84 58 83.4 61 H36.6 C36 58 35.5 55 35.2 52 Z" style={{ fill: "var(--brand-1)" }} />
          <ellipse cx="60" cy="38" rx="26" ry="6" fill={spec.foam ? "#f2dfc8" : f.base} />
          {spec.foam && <ellipse cx="60" cy="38" rx="12" ry="2.8" fill={f.base} opacity="0.7" />}
          <path d="M40 54 C42 70 48 80 54 84" stroke="#eadfca" strokeWidth="3" strokeLinecap="round" fill="none" />
        </g>
      );
    case "water":
      return (
        <g>
          <rect x="52" y="10" width="16" height="10" rx="3" style={{ fill: "var(--brand-2)" }} />
          <path d="M50 20 H70 V28 C80 32 80 40 80 46 V96 Q80 104 72 104 H48 Q40 104 40 96 V46 C40 40 40 32 50 28 Z" fill={f.base} />
          <rect x="40" y="56" width="40" height="22" fill="#fffaf2" opacity="0.85" />
          <path d="M60 60 C56 66 55 69 55 71 A5 5 0 0 0 65 71 C65 69 64 66 60 60 Z" style={{ fill: "var(--brand-2)" }} />
          <path d="M46 40 V94" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity="0.6" />
        </g>
      );
    case "popsicle":
      return (
        <g transform="rotate(-10 60 60)">
          <rect x="55" y="74" width="10" height="34" rx="5" fill="#e3c08f" />
          <path d="M40 30 C40 18 48 12 60 12 C72 12 80 18 80 30 V80 Q80 84 76 84 H44 Q40 84 40 80 Z" fill={f.base} />
          <path d="M40 60 H80 V80 Q80 84 76 84 H44 Q40 84 40 80 Z" fill={f.shade} />
          <rect x="46" y="22" width="6" height="34" rx="3" fill="#fff" opacity="0.45" />
        </g>
      );
    case "plate":
      return (
        <g>
          <ellipse cx="60" cy="84" rx="44" ry="14" fill="#fffaf2" />
          <ellipse cx="60" cy="82" rx="32" ry="9" fill="#eadfca" />
          <path d="M34 78 C34 64 50 58 60 58 C70 58 86 64 86 78 Z" fill="#d9a35b" />
          <path d="M42 70 H78 M40 76 H80 M50 62 V78 M60 60 V78 M70 62 V78" stroke="#b77c34" strokeWidth="2" />
          <Scoop f={f} cx={62} y={60} r={14} />
        </g>
      );
    case "sundae":
    default:
      return (
        <g>
          <path d="M50 106 H70 L66 100 H54 Z" fill={GLASS} />
          <rect x="57" y="78" width="6" height="24" fill={GLASS} />
          <path d="M28 58 H92 C90 74 78 82 60 82 C42 82 30 74 28 58 Z" fill={GLASS} opacity="0.95" />
          <Scoop f={f} cx={46} y={60} r={15} seed={3} />
          <Scoop f={f} cx={74} y={60} r={15} seed={9} />
          <Scoop f={f} cx={60} y={46} r={16} seed={5} />
          <circle cx="62" cy="20" r="6" fill="#d7263d" />
          <path d="M62 14 C62 8 66 6 70 6" stroke="#4e7a1f" strokeWidth="2" fill="none" strokeLinecap="round" />
        </g>
      );
  }
}
