import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { formatCents } from "@/components/ui/format";
import { Skeleton } from "@/components/ui/skeleton";
import { db } from "@/lib/db/client";
import { getReorderSuggestions } from "@/lib/services/inventory";
import { getDashboard, getSalesHeatmap, getWeekdayComparison, guayaquilDay, PRESETS, PRESET_LABEL, presetRange, type Preset } from "@/lib/services/dashboard";
import { VibeSeal } from "@/components/brand/vibe-seal";
import { CheckIcon } from "@/components/ui/icons";
import { CountUp } from "./count-up";
import { FlavorChart, HeatmapChart, HourlyChart, METHOD_LABEL, PaymentChart, pct, TopProductsChart, WeekdayCompare } from "./resumen-charts";

const dateFmt = new Intl.DateTimeFormat("es-EC", { timeZone: "America/Guayaquil", day: "numeric", month: "short", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat("es-EC", { timeZone: "America/Guayaquil", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });

const weekdayFmt = new Intl.DateTimeFormat("es-EC", { timeZone: "America/Guayaquil", weekday: "long" });

const card = "vp-rise rounded-[1.4rem] border border-line bg-surface p-5 shadow-1";
const linkCls = "font-semibold text-primary-text underline";

export function ResumenView({ preset, nowMs, canExport = false }: { preset: Preset; nowMs: number; canExport?: boolean }) {
  return (
    <>
      <header className="relative mb-6 flex items-center justify-between gap-4 overflow-hidden rounded-[1.75rem] bg-surface-2 px-5 py-5 sm:px-7">
        <div className="min-w-0">
          <h1 className="font-display text-4xl font-semibold tracking-[-0.03em]">Resumen</h1>
          <p className="mt-1 text-muted">Cifras calculadas sobre las ventas registradas (hora de Guayaquil).</p>
        </div>
        <VibeSeal size={88} className="hidden -rotate-12 sm:block" />
      </header>
      <PeriodForm preset={preset} canExport={canExport} />
      <Suspense key={preset} fallback={<DashSkeleton />}>
        <Dashboard preset={preset} nowMs={nowMs} />
      </Suspense>
    </>
  );
}

function PeriodForm({ preset, canExport }: { preset: Preset; canExport: boolean }) {
  return (
    <form method="get" aria-label="Periodo del resumen" className="mb-5 flex flex-wrap items-end gap-3">
      <fieldset className="min-w-0">
        <legend className="mb-1.5 text-sm font-semibold">Periodo</legend>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <label
              key={p}
              className="press inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-pill border border-line-strong bg-surface px-4 font-semibold hover:bg-surface-2 has-[:checked]:border-primary-brand has-[:checked]:bg-brand-1-soft has-[:checked]:text-primary-text has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus"
            >
              <input type="radio" name="periodo" value={p} defaultChecked={p === preset} className="size-4 accent-[var(--primary-strong)]" />
              {PRESET_LABEL[p]}
            </label>
          ))}
        </div>
      </fieldset>
      <button
        type="submit"
        className="press inline-flex min-h-11 items-center justify-center rounded-pill bg-primary px-5 font-semibold text-on-primary shadow-2 hover:brightness-110 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        Actualizar
      </button>
      {canExport && (
        <a
          href={`/panel/exportar/ventas?periodo=${preset}`}
          download
          aria-label={`Descargar CSV de ventas (${PRESET_LABEL[preset]})`}
          className="press inline-flex min-h-11 items-center justify-center gap-2 rounded-pill border border-line-strong bg-surface px-5 font-semibold text-ink hover:border-ink hover:bg-surface-2 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <span aria-hidden>⭳</span> Descargar CSV
        </a>
      )}
    </form>
  );
}

function DashSkeleton() {
  return (
    <div role="status" aria-label="Cargando resumen" className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-28 w-full rounded-[1.4rem]" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-64 w-full rounded-[1.4rem]" />
        <Skeleton className="h-64 w-full rounded-[1.4rem]" />
      </div>
    </div>
  );
}

function Section({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={`${card} ${className ?? ""}`}>
      <h2 className="mb-4 font-display text-xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Kpi({
  label,
  value,
  children,
  hero = false,
  i = 0,
  className = "",
}: {
  className?: string;
  label: string;
  value: ReactNode;
  children?: ReactNode;
  /** La cifra principal (ingresos): en color de marca. */
  hero?: boolean;
  i?: number;
}) {
  return (
    <div
      className={`${hero ? "vp-rise rounded-[1.4rem] bg-primary p-5 text-on-primary shadow-lift sm:row-span-2" : card} ${className}`}
      style={{ animationDelay: `${i * 60}ms` }}
    >
      <p className={`text-sm font-semibold ${hero ? "text-on-primary/85" : "text-muted"}`}>{label}</p>
      <p className={`mt-1 font-display font-bold tracking-tight tabular-nums ${hero ? "text-5xl" : "text-4xl"}`}>{value}</p>
      {children && <div className={`mt-3 text-sm ${hero ? "text-on-primary/90" : "text-muted"}`}>{children}</div>}
    </div>
  );
}

async function Dashboard({ preset, nowMs }: { preset: Preset; nowMs: number }) {
  const range = presetRange(preset, nowMs);
  let d;
  let reorderCount = 0;
  let heatmap: Awaited<ReturnType<typeof getSalesHeatmap>> | null = null;
  let compare: Awaited<ReturnType<typeof getWeekdayComparison>> | null = null;
  try {
    // Todo a la vez (un solo viaje a Turso). Aviso y gráficos independientes del periodo son opcionales:
    // si fallan, el resumen sigue sin ellos.
    [d, reorderCount, heatmap, compare] = await Promise.all([
      getDashboard({ db, now: () => nowMs }, range),
      getReorderSuggestions({ db }, nowMs).then((r) => r.length, () => 0),
      getSalesHeatmap({ db }, nowMs).catch(() => null),
      getWeekdayComparison({ db }, nowMs).catch(() => null),
    ]);
  } catch (e) {
    console.error("resumen falló", e);
    return <ErrorState title="No pudimos cargar el resumen" description="Pulsa Actualizar o inténtalo de nuevo en unos segundos." />;
  }

  const first = guayaquilDay(range.from);
  const last = guayaquilDay(range.to - 1);
  const rangeText = first === last ? dateFmt.format(range.from) : `${dateFmt.format(range.from)} al ${dateFmt.format(range.to - 1)}`;
  const empty = d.sales.count === 0 && d.voided.count === 0;
  const s = d.sales;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold" aria-live="polite">{PRESET_LABEL[preset]} · {rangeText}</p>
        {d.consistent ? (
          <p className="inline-flex items-center gap-1.5 rounded-pill bg-success-bg px-3 py-1 text-sm font-semibold text-success">
            <CheckIcon width={16} height={16} strokeWidth={2.4} />
            Las cifras coinciden con las ventas registradas
          </p>
        ) : (
          <p role="alert" className="rounded-pill bg-warning-bg px-3 py-1 text-sm font-semibold text-warning">
            <span aria-hidden>! </span>Las formas de pago no cuadran con el total de ventas; revisa los pagos.
          </p>
        )}
      </div>

      {compare && (
        <Section title="Hoy vs. la semana pasada">
          <WeekdayCompare data={compare} weekdayName={weekdayFmt.format(nowMs)} />
        </Section>
      )}

      {empty ? (
        <EmptyState
          title="Aún no hay ventas en este periodo"
          description="Cuando cobres una venta, sus cifras aparecerán aquí."
          action={<Link href="/panel/pos" className={linkCls}>Ir al punto de venta</Link>}
        />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[1.4fr_1fr_1fr]">
            <Kpi hero label="Ingresos (total con IVA)" value={<CountUp value={s.totalCents} kind="cents" />}>
              <dl className="grid grid-cols-1 gap-y-0.5 border-t border-on-primary/25 pt-3 tabular-nums lg:grid-cols-3 lg:gap-y-0">
                <div className="flex justify-between gap-3 lg:block lg:pr-3">
                  <dt>Subtotal</dt>
                  <dd className="lg:whitespace-nowrap lg:text-xl lg:font-bold">{formatCents(s.subtotalCents)}</dd>
                </div>
                <div className="flex justify-between gap-3 lg:block lg:border-l lg:border-on-primary/25 lg:px-3">
                  <dt>Descuentos</dt>
                  <dd className="lg:whitespace-nowrap lg:text-xl lg:font-bold">
                    −{formatCents(s.discountCents)}
                    {s.subtotalCents > 0 && <span className="hidden text-sm font-normal lg:block lg:whitespace-normal">{pct(s.discountCents, s.subtotalCents)} del subtotal</span>}
                  </dd>
                </div>
                <div className="flex justify-between gap-3 lg:block lg:border-l lg:border-on-primary/25 lg:pl-3">
                  <dt>IVA</dt>
                  <dd className="lg:whitespace-nowrap lg:text-xl lg:font-bold">{formatCents(s.taxCents)}</dd>
                </div>
              </dl>
            </Kpi>
            <Kpi i={1} label="Ventas completadas" value={<CountUp value={s.count} />} />
            <Kpi i={2} label="Ticket promedio" value={<CountUp value={s.avgTicketCents} kind="cents" />} />
            <Kpi i={3} className="xl:col-span-2" label="Ventas anuladas" value={<CountUp value={d.voided.count} />}>
              {d.voided.count > 0 ? `${formatCents(d.voided.totalCents)} · no incluidas en las cifras` : "Ninguna en el periodo"}
            </Kpi>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Section title="Más vendidos">
              {d.topProducts.length ? <TopProductsChart rows={d.topProducts} /> : <p className="text-muted">Sin ventas de productos.</p>}
            </Section>
            <div className="flex flex-col gap-4">
              <Section title="Forma de pago">
                {s.totalCents > 0 ? (
                  <PaymentChart rows={d.byPayment} total={s.totalCents} />
                ) : (
                  <p className="text-muted">Sin ingresos en el periodo.</p>
                )}
              </Section>
              <Section title="Ventas por hora">
                <HourlyChart rows={d.byHour} />
              </Section>
            </div>
          </div>

          <Section title="Ventas por sabor">
            {d.byFlavor.length ? (
              <>
                {d.iceCreamOfTheDay && (
                  <p className="mb-4 text-sm text-muted">
                    Helado del día (últimos 7 días): <strong className="text-ink">{d.iceCreamOfTheDay.name}</strong>
                  </p>
                )}
                <FlavorChart rows={d.byFlavor} />
              </>
            ) : (
              <p className="text-muted">Sin ventas de sabores en el periodo.</p>
            )}
          </Section>
        </>
      )}

      {heatmap && (
        <Section title="¿Cuándo se vende más? Últimos 14 días">
          <HeatmapChart data={heatmap} />
        </Section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Stock bajo">
          {d.lowStock.length === 0 ? (
            <p className="text-muted">Todos los insumos están por encima de su mínimo.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {d.lowStock.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0 truncate font-semibold">{i.name}</span>
                  <span className="shrink-0 text-sm tabular-nums">
                    {i.stockQty} {i.unit}
                    {i.minQty > 0 && <span className="text-muted"> / mín. {i.minQty}</span>}{" "}
                    <span className={`rounded-pill px-2 py-0.5 font-semibold ${i.outOfStock ? "bg-error-bg text-error" : "bg-warning-bg text-warning"}`}>
                      {i.outOfStock ? "Agotado" : "Bajo"}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {reorderCount > 0 && (
            <p role="status" className="mt-3 rounded-md border border-warning bg-warning-bg p-2 text-sm font-semibold text-warning">
              <span aria-hidden>⚠ </span>
              {reorderCount} {reorderCount === 1 ? "insumo necesita reposición" : "insumos necesitan reposición"} según el consumo reciente.
            </p>
          )}
          <p className="mt-3">
            <Link href="/panel/inventario" className={`${linkCls} inline-flex min-h-11 items-center`}>{reorderCount > 0 ? "Ver sugerencia de reposición" : "Ver inventario"}</Link>
          </p>
        </Section>

        <Section title="Últimas ventas">
          {d.recentSales.length === 0 ? (
            <p className="text-muted">Sin ventas en el periodo.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {d.recentSales.map((r) => (
                <li key={r.saleId}>
                  <Link href={`/panel/facturas/${r.invoiceId}`} className="-mx-2 flex min-h-11 flex-wrap items-center justify-between gap-x-3 rounded-[0.9rem] px-2 py-2 transition-colors duration-[var(--dur-1)] hover:bg-surface-2">
                    <span className="font-mono font-semibold text-primary-text underline">{r.numberLabel}</span>
                    <span className="font-bold tabular-nums">{formatCents(r.totalCents)}</span>
                    <span className="w-full text-sm text-muted">
                      {timeFmt.format(r.createdAt)} · {r.method ? METHOD_LABEL[r.method] : "—"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </div>
  );
}
