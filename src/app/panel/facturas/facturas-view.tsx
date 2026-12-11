import Link from "next/link";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { formatCents } from "@/components/ui/format";
import { db } from "@/lib/db/client";
import { listInvoices } from "@/lib/services/invoices";
import {
  dayEndMs,
  dayStartMs,
  formatDateTime,
  PAGE_SIZE,
  PAYMENT_LABEL,
  toQueryString,
  type ListFilters,
} from "./list-params";
import { StatusBadge } from "./status-badge";

const inputCls =
  "min-h-11 w-full rounded-md border border-line-strong bg-surface px-3 text-base text-ink placeholder:text-muted";

export function FacturasView({ filters }: { filters: ListFilters }) {
  const key = toQueryString(filters);
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">Facturas</h1>
      <p className="mb-4 text-sm text-muted">Comprobantes de demostración, sin validez tributaria.</p>
      <FiltersForm filters={filters} />
      <Suspense key={key} fallback={<ListSkeleton />}>
        <Results filters={filters} />
      </Suspense>
    </>
  );
}

function FiltersForm({ filters }: { filters: ListFilters }) {
  const active = filters.q || filters.from || filters.to || filters.status;
  return (
    <form method="get" role="search" aria-label="Filtrar facturas" className="mb-5 grid gap-3 rounded-lg border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto] lg:items-end">
      <label className="flex flex-col gap-1.5 text-sm font-semibold sm:col-span-2 lg:col-span-1">
        Número o cliente
        <input name="q" type="search" defaultValue={filters.q} maxLength={100} placeholder="001-001-… o nombre" className={inputCls} />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Desde
        <input name="from" type="date" defaultValue={filters.from} className={inputCls} />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Hasta
        <input name="to" type="date" defaultValue={filters.to} className={inputCls} />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Estado
        <select name="status" defaultValue={filters.status} className={inputCls}>
          <option value="">Todos</option>
          <option value="emitida">Emitidas</option>
          <option value="anulada">Anuladas</option>
        </select>
      </label>
      <div className="flex gap-2 sm:col-span-2 lg:col-span-1">
        <button type="submit" className="inline-flex min-h-11 flex-1 items-center justify-center rounded-md bg-primary px-4 font-semibold text-on-primary shadow-1 hover:brightness-110 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus">
          Filtrar
        </button>
        {active ? (
          <Link href="/panel/facturas" className="inline-flex min-h-11 items-center justify-center rounded-md border border-line-strong px-4 font-semibold hover:bg-surface-2">
            Limpiar
          </Link>
        ) : null}
      </div>
    </form>
  );
}

function ListSkeleton() {
  return (
    <div role="status" aria-label="Cargando facturas" className="flex flex-col gap-3">
      <Skeleton className="h-10 w-full" />
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="h-14 w-full" />
      ))}
    </div>
  );
}

async function Results({ filters }: { filters: ListFilters }) {
  let data;
  try {
    data = await listInvoices(
      { db },
      {
        q: filters.q || undefined,
        status: filters.status || undefined,
        from: filters.from ? dayStartMs(filters.from) : undefined,
        to: filters.to ? dayEndMs(filters.to) : undefined,
        limit: PAGE_SIZE,
        offset: (filters.page - 1) * PAGE_SIZE,
      },
    );
  } catch (e) {
    console.error("listar facturas falló", e);
    return <ErrorState title="No pudimos cargar las facturas" description="Inténtalo de nuevo en unos segundos." />;
  }
  const { rows, total } = data;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  if (total === 0) {
    const filtered = filters.q || filters.from || filters.to || filters.status;
    return (
      <EmptyState
        title={filtered ? "Ninguna factura coincide con el filtro" : "Aún no hay facturas"}
        description={filtered ? "Prueba con otro rango de fechas o con otro texto." : "Las facturas aparecerán aquí al cobrar una venta."}
      />
    );
  }
  if (rows.length === 0) {
    return (
      <EmptyState
        title="Esa página no existe"
        action={<Link className="font-semibold text-primary-text underline" href={`/panel/facturas${toQueryString({ ...filters, page: pages })}`}>Ir a la última página</Link>}
      />
    );
  }

  return (
    <section aria-label="Resultados" className="@container">
      <p className="mb-3 text-sm text-muted" aria-live="polite">
        {total} {total === 1 ? "factura" : "facturas"} · página {filters.page} de {pages}
      </p>

      <table className="hidden w-full border-collapse text-left @3xl:table">
        <caption className="sr-only">Facturas, más recientes primero</caption>
        <thead>
          <tr className="border-b-2 border-line-strong text-sm text-muted">
            <th scope="col" className="py-2 pr-3">Número</th>
            <th scope="col" className="py-2 pr-3">Fecha y hora</th>
            <th scope="col" className="py-2 pr-3">Cliente</th>
            <th scope="col" className="py-2 pr-3">Pago</th>
            <th scope="col" className="py-2 pr-3 text-right">Total</th>
            <th scope="col" className="py-2">Estado</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-b border-line hover:bg-surface-2">
              <th scope="row" className="py-3 pr-3 font-mono font-semibold">
                <Link href={`/panel/facturas/${r.id}`} className="inline-flex min-h-11 items-center text-primary-text underline">
                  {r.numberLabel}
                </Link>
              </th>
              <td className="py-3 pr-3 tabular-nums">{formatDateTime(r.createdAt)}</td>
              <td className="py-3 pr-3">{r.customerName}</td>
              <td className="py-3 pr-3">{r.paymentMethod ? PAYMENT_LABEL[r.paymentMethod] : "—"}</td>
              <td className="py-3 pr-3 text-right font-semibold tabular-nums">{formatCents(r.totalCents)}</td>
              <td className="py-3"><StatusBadge status={r.status} /></td>
            </tr>
          ))}
        </tbody>
      </table>

      <ul className="flex flex-col gap-3 @3xl:hidden">
        {rows.map((r) => (
          <li key={r.id}>
            <Link href={`/panel/facturas/${r.id}`} className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-4 shadow-1 active:bg-surface-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-semibold text-primary-text underline">{r.numberLabel}</span>
                <StatusBadge status={r.status} />
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span>{r.customerName}</span>
                <span className="text-lg font-bold tabular-nums">{formatCents(r.totalCents)}</span>
              </div>
              <div className="flex justify-between gap-2 text-sm text-muted">
                <span className="tabular-nums">{formatDateTime(r.createdAt)}</span>
                <span>{r.paymentMethod ? PAYMENT_LABEL[r.paymentMethod] : "—"}</span>
              </div>
            </Link>
          </li>
        ))}
      </ul>

      {pages > 1 && (
        <nav aria-label="Paginación" className="mt-5 flex items-center justify-between gap-3">
          <PageLink filters={filters} page={filters.page - 1} disabled={filters.page <= 1}>← Anterior</PageLink>
          <span className="text-sm text-muted">Página {filters.page} de {pages}</span>
          <PageLink filters={filters} page={filters.page + 1} disabled={filters.page >= pages}>Siguiente →</PageLink>
        </nav>
      )}
    </section>
  );
}

function PageLink({ filters, page, disabled, children }: { filters: ListFilters; page: number; disabled: boolean; children: React.ReactNode }) {
  const cls = "inline-flex min-h-11 items-center rounded-md border border-line-strong px-4 font-semibold";
  if (disabled) return <span aria-disabled="true" className={`${cls} opacity-50`}>{children}</span>;
  return <Link href={`/panel/facturas${toQueryString({ ...filters, page })}`} className={`${cls} hover:bg-surface-2`}>{children}</Link>;
}
