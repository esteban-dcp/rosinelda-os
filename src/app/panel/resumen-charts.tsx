import { formatCents } from "@/components/ui/format";
import { variation, type DashboardData, type PaymentMethod, type SalesHeatmap, type WeekdayComparison } from "@/lib/services/dashboard";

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

// ───────────── Mapa de calor día × hora (últimos 14 días) ─────────────

/** Escala secuencial de marca: 0 = superficie; 1..4 = rojo del Vibe Pack mezclado con la superficie. */
const HEAT_STEPS = [
  "var(--surface-2)",
  "color-mix(in srgb, var(--brand-1) 28%, var(--surface))",
  "color-mix(in srgb, var(--brand-1) 52%, var(--surface))",
  "color-mix(in srgb, var(--brand-1) 76%, var(--surface))",
  "var(--brand-1)",
];
export function heatLevel(count: number, max: number): number {
  if (count <= 0 || max <= 0) return 0;
  return Math.min(4, Math.max(1, Math.ceil((count / max) * 4)));
}
const DAY_SHORT = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const ventas = (n: number) => `${n} ${n === 1 ? "venta" : "ventas"}`;

export function HeatmapChart({ data }: { data: SalesHeatmap }) {
  const cells = data.rows.flatMap((r) => r.cells.map((c) => ({ ...c, label: r.label })));
  const peak = cells.reduce<(typeof cells)[number] | null>((p, c) => (c.count > 0 && (!p || c.count > p.count || (c.count === p.count && c.totalCents > p.totalCents)) ? c : p), null);
  const byDay = data.rows.map((r) => ({ label: r.label, count: r.cells.reduce((a, c) => a + c.count, 0) }));
  const bestDay = byDay.reduce((p, d) => (d.count > p.count ? d : p), byDay[0]!);
  const summary = peak
    ? `Mapa de calor de ventas de los últimos 14 días por día de la semana y hora (9:00 a 19:59). Franja más fuerte: ${peak.label} a las ${hourLabel(peak.hour)} con ${ventas(peak.count)}. Día con más ventas: ${bestDay.label} con ${ventas(bestDay.count)}. Detalle en la tabla siguiente.`
    : "Mapa de calor de ventas de los últimos 14 días: sin ventas entre 9:00 y 19:59.";
  return (
    <figure>
      <div role="img" aria-label={summary} className="overflow-x-auto">
        <div className="grid min-w-[17rem] grid-cols-[2.6rem_repeat(11,minmax(0,1fr))] gap-[3px] text-xs tabular-nums">
          <span />
          {data.hours.map((h) => (
            <span key={h} aria-hidden className="pb-0.5 text-center text-muted">
              {h % 2 === 1 ? h : ""}
            </span>
          ))}
          {data.rows.map((r) => (
            <div key={r.weekday} className="contents">
              <span aria-hidden className="flex items-center font-semibold text-muted">
                {DAY_SHORT[r.weekday]}
              </span>
              {r.cells.map((c) => {
                const lvl = heatLevel(c.count, data.maxCount);
                const isPeak = peak !== null && c.weekday === peak.weekday && c.hour === peak.hour;
                return (
                  <span
                    key={c.hour}
                    title={`${r.label} ${hourLabel(c.hour)}: ${ventas(c.count)} · ${formatCents(c.totalCents)}`}
                    className={`vp-heat aspect-square min-h-5 rounded-[0.3rem] ${lvl === 0 ? "border border-line" : ""} ${isPeak ? "outline-2 outline-offset-1 outline-ink" : ""}`}
                    style={{ background: HEAT_STEPS[lvl], ["--i" as string]: r.weekday + c.hour - 9 }}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <div aria-hidden className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          Menos
          {HEAT_STEPS.map((bg, i) => (
            <span key={i} className={`size-3.5 rounded-[0.25rem] ${i === 0 ? "border border-line" : ""}`} style={{ background: bg }} />
          ))}
          Más
        </span>
        <span>Columnas: hora (9 a 19 h). Recuadro: franja más fuerte.</span>
      </div>
      {data.outsideCount > 0 && (
        <p className="mt-2 text-xs text-muted">{ventas(data.outsideCount)} fuera de 9:00–19:59 no se dibujan.</p>
      )}
      {/* Contenedor sr-only (no la tabla): una tabla ancha ignora el ancho de 1 px y desborda en celular. */}
      <div className="sr-only">
      <table>
        <caption>Ventas por día de la semana y hora, últimos 14 días (hora de Guayaquil)</caption>
        <thead>
          <tr>
            <th scope="col">Día</th>
            {data.hours.map((h) => (
              <th key={h} scope="col">
                {hourLabel(h)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((r) => (
            <tr key={r.weekday}>
              <th scope="row">{r.label}</th>
              {r.cells.map((c) => (
                <td key={c.hour}>{c.count}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </figure>
  );
}

// ───────────── Hoy vs. mismo día de la semana pasada ─────────────

const pctFmt = new Intl.NumberFormat("es-EC", { maximumFractionDigits: 1 });

function Delta({ current, previous }: { current: number; previous: number }) {
  const v = variation(current, previous);
  const tone = v.dir === "up" ? "bg-success-bg text-success" : v.dir === "down" ? "bg-error-bg text-error" : "bg-surface-2 text-muted";
  const arrow = v.dir === "up" ? "↑" : v.dir === "down" ? "↓" : "→";
  const text =
    v.pct === null ? (v.dir === "up" ? "nuevo" : "sin cambio") : v.dir === "same" ? "igual" : `${pctFmt.format(Math.abs(v.pct))} %`;
  const sr = v.pct === null ? (v.dir === "up" ? "sin ventas la semana pasada para comparar" : "sin cambio") : v.dir === "same" ? "sin cambio" : `${v.dir === "up" ? "subió" : "bajó"} ${pctFmt.format(Math.abs(v.pct))} %`;
  return (
    <span className={`inline-flex items-center gap-1 rounded-pill px-2.5 py-0.5 text-sm font-bold ${tone}`}>
      <span aria-hidden>{arrow}</span>
      <span aria-hidden>{text}</span>
      <span className="sr-only">{sr}</span>
    </span>
  );
}

export function WeekdayCompare({ data, weekdayName }: { data: WeekdayComparison; weekdayName: string }) {
  const items = [
    { label: "Ventas", cur: data.today.count, prev: data.lastWeek.count, fmt: (n: number) => String(n) },
    { label: "Ingresos", cur: data.today.totalCents, prev: data.lastWeek.totalCents, fmt: formatCents },
    { label: "Ticket medio", cur: data.today.avgTicketCents, prev: data.lastWeek.avgTicketCents, fmt: formatCents },
  ];
  return (
    <div>
      <p className="mb-3 text-sm text-muted">
        Hoy hasta ahora frente al {weekdayName.toLowerCase()} pasado hasta la misma hora.
      </p>
      <dl className="grid gap-3 sm:grid-cols-3">
        {items.map((it) => (
          <div key={it.label} className="rounded-[1.1rem] bg-surface-2 p-3.5">
            <dt className="text-sm font-semibold text-muted">{it.label}</dt>
            <dd className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
              <span className="font-display text-2xl font-bold tabular-nums">{it.fmt(it.cur)}</span>
              <Delta current={it.cur} previous={it.prev} />
              <span className="w-full text-sm text-muted tabular-nums">
                Semana pasada: {it.fmt(it.prev)}
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
