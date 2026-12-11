import type { ReactNode } from "react";
import { Cone, Scoop } from "@/components/product-visual";
import { productVisual, type Flavor } from "@/components/product-visual-data";
import { cn } from "@/components/ui/cn";
import type { BaseKind } from "./builder-core";
import "./builder.css";

type Pt = { x: number; y: number; r: number };

/** Dónde se asienta cada bola (base de la bola en y), según la base y cuántas hay. */
function scoopSpots(kind: BaseKind, n: number): Pt[] {
  if (kind === "cono") return Array.from({ length: n }, (_, i) => ({ x: 60, y: 58 - i * 25, r: 21 }));
  const cup: Pt[][] = [
    [],
    [{ x: 60, y: 60, r: 20 }],
    [{ x: 47, y: 62, r: 17 }, { x: 73, y: 62, r: 17 }],
    [{ x: 46, y: 62, r: 16 }, { x: 74, y: 62, r: 16 }, { x: 60, y: 44, r: 17 }],
    [{ x: 46, y: 62, r: 16 }, { x: 74, y: 62, r: 16 }, { x: 60, y: 44, r: 17 }, { x: 60, y: 20, r: 16 }],
  ];
  return cup[Math.min(n, 4)] ?? cup[4];
}

// Colores de alimento (datos, como en product-visual): grageas de colores, cereza.
const SPRINKLES = ["#f48fb1", "#6bc4e8", "#f5ce3e", "#8bd17c", "#ffffff", "#c58bf0"];

function Topping({ name, at, qty }: { name: string; at: Pt; qty: number }) {
  const spec = productVisual(name, "topping");
  const { x, y, r } = at;
  const top = y - r * 1.45;
  switch (spec.kind) {
    case "syrup": {
      const w = r * 1.7;
      const seg = w / 4;
      const depths = [0.55, 0.25, 0.7, 0.3];
      let back = "";
      for (const d of depths) back += ` q ${-seg / 2} ${r * d} ${-seg} 0`;
      return (
        <path
          d={`M ${x - w / 2} ${y - r * 0.85} C ${x - r * 0.8} ${top - 2} ${x + r * 0.8} ${top - 2} ${x + w / 2} ${y - r * 0.85}${back} Z`}
          fill={spec.flavor.base}
          opacity="0.95"
        />
      );
    }
    case "sprinkles":
      return (
        <g>
          {Array.from({ length: 7 * qty }, (_, i) => {
            const a = (i * 137.5 * Math.PI) / 180;
            const k = 0.25 + ((i * 7) % 10) / 16;
            const px = x + Math.cos(a) * r * 0.75 * k;
            const py = top + r * 0.45 + Math.sin(a) * r * 0.35 * k;
            return <rect key={i} x={px - 2.5} y={py - 1} width="5" height="2" rx="1" fill={SPRINKLES[i % SPRINKLES.length]} transform={`rotate(${(i * 53) % 180} ${px} ${py})`} />;
          })}
        </g>
      );
    case "nuts":
      return (
        <g>
          {Array.from({ length: 4 * qty }, (_, i) => {
            const px = x - r * 0.55 + ((i * 11) % 9) * (r * 0.14);
            const py = top + r * 0.35 + ((i * 5) % 3) * 3;
            return <ellipse key={i} cx={px} cy={py} rx="3" ry="2.2" fill={i % 2 ? spec.flavor.base : spec.flavor.shade} transform={`rotate(${i * 40} ${px} ${py})`} />;
          })}
        </g>
      );
    case "cream":
      return (
        <g>
          <path
            d={`M ${x - 13} ${top + 6} C ${x - 14} ${top - 2} ${x - 7} ${top - 4} ${x - 4} ${top - 3} C ${x - 4} ${top - 10} ${x + 5} ${top - 12} ${x + 6} ${top - 5} C ${x + 11} ${top - 5} ${x + 15} ${top} ${x + 13} ${top + 6} Z`}
            fill={spec.flavor.base}
          />
          <path d={`M ${x + 1} ${top - 11} C ${x} ${top - 16} ${x + 4} ${top - 19} ${x + 6} ${top - 19} C ${x + 5} ${top - 15} ${x + 7} ${top - 12} ${x + 1} ${top - 11} Z`} fill={spec.flavor.base} />
          <path d={`M ${x - 8} ${top + 1} C ${x - 4} ${top + 4} ${x + 2} ${top + 3} ${x + 5} ${top - 1}`} stroke={spec.flavor.shade} strokeWidth="1.6" fill="none" strokeLinecap="round" />
        </g>
      );
    case "fruit":
      return (
        <g>
          <circle cx={x + 3} cy={top - 6} r="5.5" fill="#d7263d" />
          <circle cx={x + 1.4} cy={top - 7.6} r="1.6" fill="#fff" opacity="0.6" />
          <path d={`M ${x + 3} ${top - 11} C ${x + 3} ${top - 17} ${x + 7} ${top - 19} ${x + 11} ${top - 19}`} stroke="#4e7a1f" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        </g>
      );
    default:
      return null;
  }
}

/** Orden en que se apilan los toppings (la cereza y la crema siempre encima). */
const TOPPING_ORDER: Record<string, number> = { syrup: 0, nuts: 1, sprinkles: 2, cream: 3, fruit: 4 };

/**
 * Vista previa del helado armado: la base (cono o copa) con las bolas apiladas en el color real
 * de cada sabor y los toppings encima. Cada bola nueva "cae" y se asienta (solo transform/opacity).
 * Decorativa: el resumen en texto está al lado.
 */
export function BuiltIcecream({
  baseKind,
  scoops,
  toppings,
  className,
}: {
  baseKind: BaseKind | null;
  /** Nombres de sabor, uno por bola, de abajo hacia arriba. */
  scoops: string[];
  toppings: { name: string; qty: number }[];
  className?: string;
}) {
  const kind = baseKind ?? "cono";
  const spots = scoopSpots(kind, scoops.length);
  const top = spots.reduce<Pt | null>((t, p) => (!t || p.y - p.r * 1.45 < t.y - t.r * 1.45 ? p : t), null);
  const flavors: Flavor[] = scoops.map((n) => productVisual(n, "sabor").flavor);
  const cone = productVisual("Cono", "cono").flavor;
  const sorted = [...toppings].sort(
    (a, b) => (TOPPING_ORDER[productVisual(a.name, "topping").kind] ?? 9) - (TOPPING_ORDER[productVisual(b.name, "topping").kind] ?? 9),
  );

  let baseArt: ReactNode = null;
  if (baseKind === "cono") baseArt = <Cone f={cone} />;
  else if (baseKind === "copa")
    baseArt = (
      <g>
        <path d="M48 108 H72 L67 101 H53 Z" fill="#ffffff" />
        <rect x="57" y="80" width="6" height="22" fill="#ffffff" />
        <path d="M26 58 H94 C92 75 79 84 60 84 C41 84 28 75 26 58 Z" fill="#ffffff" opacity="0.95" />
        <path d="M32 64 C36 74 44 79 52 80" stroke="#eadfca" strokeWidth="3" strokeLinecap="round" fill="none" />
      </g>
    );

  return (
    <svg viewBox="0 -44 120 156" aria-hidden focusable="false" className={cn("block", className)}>
      <ellipse cx="60" cy="108" rx="26" ry="3.5" fill="#2b1b24" opacity="0.1" />
      {baseArt ? (
        <g key={kind} className="bld-pop">
          {baseArt}
        </g>
      ) : (
        <path d="M42 58 L60 104 L78 58 Z" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="5 5" opacity="0.35" />
      )}
      {spots.length === 0 && baseArt && (
        <ellipse cx="60" cy={kind === "cono" ? 40 : 46} rx="19" ry="17" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="5 5" opacity="0.3" />
      )}
      {spots.map((p, i) => (
        <g key={`${i}-${scoops[i]}`} className="bld-drop">
          <Scoop f={flavors[i]} cx={p.x} y={p.y} r={p.r} seed={3 + i * 4} />
        </g>
      ))}
      {top &&
        sorted.map((t) => (
          <g key={t.name} className="bld-pop">
            <Topping name={t.name} at={top} qty={t.qty} />
          </g>
        ))}
    </svg>
  );
}
