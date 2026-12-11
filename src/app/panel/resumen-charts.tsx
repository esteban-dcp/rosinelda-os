import { formatCents } from "@/components/ui/format";
import type { DashboardData, PaymentMethod } from "@/lib/services/dashboard";

export const METHOD_LABEL: Record<PaymentMethod, string> = {
  efectivo: "Efectivo",
  tarjeta: "Tarjeta",
  transferencia: "Transferencia",
};

const nf = new Intl.NumberFormat("es-EC", { maximumFractionDigits: 1 });
export const pct = (part: number, whole: number) => (whole > 0 ? `${nf.format(Math.round((part / whole) * 1000) / 10)} %` : "0 %");
const hourLabel = (h: number) => `${String(h).padStart(2, "0")}:00`;

/** Barras horizontales; los valores van como texto, no solo como longitud. */
export function TopProductsChart({ rows }: { rows: DashboardData["topProducts"] }) {
  const max = Math.max(...rows.map((r) => r.qty), 1);
  return (
    <ol className="flex flex-col gap-3">
      {rows.map((r, i) => (
        <li key={r.productId}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate font-semibold">
              <span className="text-muted">{i + 1}. </span>
              {r.name}
            </span>
            <span className="shrink-0 tabular-nums">
              <strong>{r.qty}</strong> u · {formatCents(r.revenueCents)}
            </span>
          </div>
          <div className="mt-1.5 h-3.5 rounded-pill bg-surface-2" aria-hidden>
            {/* La barra crece al aparecer con scaleX (vp-grow-x), escalonada por puesto */}
            <div
              className="vp-grow-x h-full rounded-pill bg-brand-1"
              style={{ width: `${Math.max((r.qty / max) * 100, 2)}%`, ["--i" as string]: i }}
            />
          </div>
        </li>
      ))}
    </ol>
  );
}

/**
 * Ventas por sabor: barras horizontales. Alternativa textual: aria-label con el resumen + tabla solo para
 * lectores de pantalla; las barras (decorativas) crecen con transform (vp-grow-x, respeta movimiento reducido).
 */
export function FlavorChart({ rows }: { rows: DashboardData["byFlavor"] }) {
  const max = Math.max(...rows.map((r) => r.qty), 1);
  const label = `Ventas por sabor, de mayor a menor: ${rows.map((r) => `${r.name} ${r.qty} ${r.qty === 1 ? "bola" : "bolas"}`).join(", ")}. Detalle en la tabla siguiente.`;
  return (
    <figure>
      <div role="img" aria-label={label}>
        <ol className="flex flex-col gap-3">
          {rows.map((r, i) => (
            <li key={r.productId}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 truncate font-semibold">
                  <span className="text-muted">{i + 1}. </span>
                  {r.name}
                </span>
                <span className="shrink-0 tabular-nums">
                  <strong>{r.qty}</strong> u · {formatCents(r.revenueCents)}
                </span>
              </div>
              <div className="mt-1.5 h-3.5 rounded-pill bg-surface-2" aria-hidden>
                <div
                  className="vp-grow-x h-full rounded-pill bg-brand-2"
                  style={{ width: `${Math.max((r.qty / max) * 100, 2)}%`, ["--i" as string]: i }}
                />
              </div>
            </li>
          ))}
        </ol>
      </div>
      <table className="sr-only">
        <caption>Ventas por sabor en el periodo</caption>
        <thead>
          <tr>
            <th scope="col">Sabor</th>
            <th scope="col">Unidades</th>
            <th scope="col">Ingresos</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.productId}>
              <th scope="row">{r.name}</th>
              <td>{r.qty}</td>
              <td>{formatCents(r.revenueCents)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

// Color + patrón distinto por forma de pago (el color nunca es el único portador de significado).
const SEG_STYLE: Record<PaymentMethod, string> = {
  efectivo: "var(--brand-1)",
  tarjeta: "repeating-linear-gradient(45deg, var(--brand-2) 0 6px, color-mix(in srgb, var(--brand-2) 45%, var(--surface)) 6px 12px)",
  transferencia: "radial-gradient(var(--on-accent) 1.2px, transparent 1.6px) 0 0 / 7px 7px, var(--brand-3)",
};

export function PaymentChart({ rows, total }: { rows: DashboardData["byPayment"]; total: number }) {
  const summary = rows.map((r) => `${METHOD_LABEL[r.method]} ${formatCents(r.totalCents)} (${pct(r.totalCents, total)})`).join(", ");
  return (
    <div>
      <div role="img" aria-label={`Total por forma de pago: ${summary}`} className="flex h-7 overflow-hidden rounded-pill border border-line-strong bg-surface-2">
        {rows.map((r, i) =>
          r.totalCents > 0 ? (
            <div
              key={r.method}
              className="vp-grow-x"
              style={{ width: `${(r.totalCents / total) * 100}%`, background: SEG_STYLE[r.method], ["--i" as string]: i * 2 }}
            />
          ) : null,
        )}
      </div>
      <ul className="mt-4 flex flex-col gap-2">
        {rows.map((r) => (
          <li key={r.method} className="flex items-center gap-3 text-sm">
            <span aria-hidden className="size-5 shrink-0 rounded-sm border border-line-strong" style={{ background: SEG_STYLE[r.method] }} />
            <span className="min-w-0 flex-1 font-semibold">
              {METHOD_LABEL[r.method]} <span className="font-normal text-muted">· {r.count} {r.count === 1 ? "venta" : "ventas"}</span>
            </span>
            <span className="shrink-0 tabular-nums">
              <strong>{formatCents(r.totalCents)}</strong> · {pct(r.totalCents, total)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const W = 480;
const H = 150;
const PAD_B = 4;
const PAD_T = 6;

/** Barras SVG por hora (hora de Guayaquil). Alternativa textual: aria-label + tabla solo para lectores de pantalla. */
export function HourlyChart({ rows }: { rows: DashboardData["byHour"] }) {
  const max = Math.max(...rows.map((r) => r.totalCents), 1);
  const active = rows.filter((r) => r.count > 0);
  const peak = active.reduce<(typeof rows)[number] | null>((p, r) => (!p || r.totalCents > p.totalCents ? r : p), null);
  const slot = W / 24;
  const label = peak
    ? `Ventas por hora. Hora más fuerte: ${hourLabel(peak.hour)} con ${formatCents(peak.totalCents)} en ${peak.count} ${peak.count === 1 ? "venta" : "ventas"}. Detalle en la tabla siguiente.`
    : "Ventas por hora: sin ventas";
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="h-auto w-full text-ink">
        <line x1="0" x2={W} y1={H - PAD_B} y2={H - PAD_B} stroke="var(--line-strong)" strokeWidth="1" />
        {rows.map((r) => {
          const h = r.totalCents > 0 ? Math.max(((H - PAD_B - PAD_T) * r.totalCents) / max, 3) : 0;
          return (
            <rect
              key={r.hour}
              className="vp-grow-y"
              style={{ ["--i" as string]: r.hour }}
              x={r.hour * slot + 3}
              y={H - PAD_B - h}
              width={slot - 6}
              height={h}
              rx="3"
              fill="var(--brand-1)"
            >
              <title>{`${hourLabel(r.hour)}: ${formatCents(r.totalCents)} (${r.count})`}</title>
            </rect>
          );
        })}
      </svg>
      {/* Etiquetas del eje en HTML: no se encogen con el SVG en pantallas angostas. */}
      <div aria-hidden className="relative mt-1 h-5 text-xs tabular-nums text-muted">
        {[0, 6, 12, 18, 23].map((h) => (
          <span key={h} className="absolute -translate-x-1/2" style={{ left: `${((h + 0.5) / 24) * 100}%` }}>
            {String(h).padStart(2, "0")}h
          </span>
        ))}
      </div>
      <table className="sr-only">
        <caption>Ventas por hora (hora de Guayaquil)</caption>
        <thead>
          <tr>
            <th scope="col">Hora</th>
            <th scope="col">Ventas</th>
            <th scope="col">Total</th>
          </tr>
        </thead>
        <tbody>
          {active.map((r) => (
            <tr key={r.hour}>
              <th scope="row">{hourLabel(r.hour)}</th>
              <td>{r.count}</td>
              <td>{formatCents(r.totalCents)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <figcaption className="mt-1 text-xs text-muted">Eje: hora del día (Guayaquil). Altura: total vendido.</figcaption>
    </figure>
  );
}
