import Link from "next/link";
import { Suspense } from "react";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/components/ui/cn";
import { db } from "@/lib/db/client";
import {
  getLowStockSupplies,
  getRecipe,
  getReorderSuggestions,
  listMovements,
  listProductsWithRecipeStatus,
  listSupplies,
} from "@/lib/services/inventory";
import { formatDateTime, HISTORY_PAGE_SIZE, historyQuery, dayEndMs, dayStartMs, TABS, type HistoryFilters, type InventoryParams, type Tab } from "./list-params";
import { formatDelta, formatQty, TYPE_ICON, TYPE_LABEL } from "./format";
import { RecipeEditor } from "./recipe-editor";
import { SuppliesPanel } from "./supplies-panel";

const TAB_LABEL: Record<Tab, string> = { insumos: "Insumos", historial: "Historial", recetas: "Recetas" };
const inputCls = "min-h-11 w-full rounded-md border border-line-strong bg-surface px-3 text-base text-ink placeholder:text-muted";

export function InventarioView({ params, canEdit, canExport = false, nowMs }: { params: InventoryParams; canEdit: boolean; canExport?: boolean; nowMs: number }) {
  const { tab } = params;
  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">Inventario</h1>
      <p className="mb-4 text-sm text-muted">Existencias, ingresos, historial de movimientos y recetas por producto.</p>
      {!canEdit && (
        <p role="note" className="mb-4 rounded-md border border-line-strong bg-surface-2 p-3 text-sm">
          <strong>Solo lectura.</strong> Tu rol puede consultar el inventario, pero solo un administrador puede modificarlo.
        </p>
      )}
      <Suspense fallback={<Skeleton className="mb-4 h-16 w-full" />}>
        <LowStockAlert />
      </Suspense>
      <nav aria-label="Secciones del inventario" className="mb-5 flex gap-1 overflow-x-auto border-b border-line-strong">
        {TABS.map((t) => (
          <Link
            key={t}
            href={t === "insumos" ? "/panel/inventario" : `/panel/inventario?tab=${t}`}
            aria-current={t === tab ? "page" : undefined}
            className={cn(
              "inline-flex min-h-11 items-center whitespace-nowrap rounded-t-md border-b-4 px-4 font-semibold focus-visible:outline-3 focus-visible:outline-focus",
              t === tab ? "border-primary text-primary-text" : "border-transparent text-muted hover:bg-surface-2",
            )}
          >
            {TAB_LABEL[t]}
          </Link>
        ))}
      </nav>
      <Suspense key={JSON.stringify(params)} fallback={<TabSkeleton />}>
        {tab === "insumos" && <SuppliesTab canEdit={canEdit} canExport={canExport} nowMs={nowMs} />}
        {tab === "historial" && <HistoryTab filters={params.history} />}
        {tab === "recetas" && <RecipesTab productId={params.product} canEdit={canEdit} />}
      </Suspense>
    </>
  );
}

function TabSkeleton() {
  return (
    <div role="status" aria-label="Cargando" className="flex flex-col gap-3">
      <Skeleton className="h-11 w-full" />
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="h-14 w-full" />
      ))}
    </div>
  );
}

const loadError = (what: string) => <ErrorState title={`No pudimos cargar ${what}`} description="Inténtalo de nuevo en unos segundos." />;

async function LowStockAlert() {
  let low;
  try {
    low = await getLowStockSupplies({ db });
  } catch (e) {
    console.error("alerta de stock falló", e);
    return null;
  }
  if (low.length === 0) return null;
  const out = low.filter((s) => s.status === "agotado");
  const under = low.length - out.length;
  const parts = [under > 0 && `${under} ${under === 1 ? "insumo bajo" : "insumos bajo"} el mínimo`, out.length > 0 && `${out.length} ${out.length === 1 ? "agotado" : "agotados"}`].filter(Boolean);
  return (
    <section role="alert" aria-label="Alerta de stock" className="mb-4 rounded-lg border-2 border-warning bg-warning-bg p-4 text-warning">
      <p className="text-lg font-bold">
        <span aria-hidden>⚠ </span>
        {parts.join(" y ")}
      </p>
      <ul className="mt-2 flex flex-wrap gap-2">
        {low.map((s) => (
          <li key={s.id} className="rounded-full border border-current px-3 py-1 text-sm font-semibold">
            {s.name}: {s.status === "agotado" ? "agotado" : `${formatQty(s.stockQty, s.unit)} (mín. ${formatQty(s.minQty, s.unit)})`}
          </li>
        ))}
      </ul>
    </section>
  );
}

async function SuppliesTab({ canEdit, canExport, nowMs }: { canEdit: boolean; canExport: boolean; nowMs: number }) {
  // La sugerencia es un extra: si falla, la lista de insumos se muestra igual. Se piden a la vez.
  const suggestionsP = getReorderSuggestions({ db }, nowMs).catch((e) => {
    console.error("sugerencia de reposición falló", e);
    return [];
  });
  let supplies;
  try {
    supplies = await listSupplies({ db });
  } catch (e) {
    console.error("listar insumos falló", e);
    return loadError("los insumos");
  }
  const suggestions = await suggestionsP;
  return <SuppliesPanel supplies={supplies} canEdit={canEdit} canExport={canExport} nowMs={nowMs} suggestions={suggestions} />;
}

async function HistoryTab({ filters }: { filters: HistoryFilters }) {
  let data, supplies;
  try {
    [supplies, data] = await Promise.all([
      listSupplies({ db }),
      listMovements(
        { db },
        {
          supplyId: filters.supply || undefined,
          type: filters.type || undefined,
          from: filters.from ? dayStartMs(filters.from) : undefined,
          to: filters.to ? dayEndMs(filters.to) : undefined,
          limit: HISTORY_PAGE_SIZE,
          offset: (filters.page - 1) * HISTORY_PAGE_SIZE,
        },
      ),
    ]);
  } catch (e) {
    console.error("listar movimientos falló", e);
    return loadError("el historial");
  }
  const { rows, total } = data;
  const pages = Math.max(1, Math.ceil(total / HISTORY_PAGE_SIZE));
  const active = filters.supply || filters.type || filters.from || filters.to;
  return (
    <section aria-label="Historial de movimientos" className="@container">
      <form method="get" role="search" aria-label="Filtrar movimientos" className="mb-5 grid gap-3 rounded-lg border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto] lg:items-end">
        <input type="hidden" name="tab" value="historial" />
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Insumo
          <select name="supply" defaultValue={filters.supply} className={inputCls}>
            <option value="">Todos</option>
            {supplies.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Tipo
          <select name="type" defaultValue={filters.type} className={inputCls}>
            <option value="">Todos</option>
            {(Object.keys(TYPE_LABEL) as (keyof typeof TYPE_LABEL)[]).map((t) => (
              <option key={t} value={t}>{TYPE_LABEL[t]}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Desde
          <input name="from" type="date" defaultValue={filters.from} className={inputCls} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Hasta
          <input name="to" type="date" defaultValue={filters.to} className={inputCls} />
        </label>
        <div className="flex gap-2 sm:col-span-2 lg:col-span-1">
          <button type="submit" className="inline-flex min-h-11 flex-1 items-center justify-center rounded-md bg-primary px-4 font-semibold text-on-primary shadow-1 hover:brightness-110 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus">
            Filtrar
          </button>
          {active ? (
            <Link href="/panel/inventario?tab=historial" className="inline-flex min-h-11 items-center justify-center rounded-md border border-line-strong px-4 font-semibold hover:bg-surface-2">
              Limpiar
            </Link>
          ) : null}
        </div>
      </form>

      {total === 0 ? (
        <EmptyState title={active ? "Ningún movimiento coincide con el filtro" : "Aún no hay movimientos"} description={active ? "Prueba con otro rango de fechas, insumo o tipo." : "Los ingresos, ajustes y ventas aparecerán aquí."} />
      ) : rows.length === 0 ? (
        <EmptyState title="Esa página no existe" action={<Link className="font-semibold text-primary-text underline" href={`/panel/inventario${historyQuery({ ...filters, page: pages })}`}>Ir a la última página</Link>} />
      ) : (
        <>
          <p className="mb-3 text-sm text-muted" aria-live="polite">
            {total} {total === 1 ? "movimiento" : "movimientos"} · página {filters.page} de {pages}
          </p>
          <table className="hidden w-full border-collapse text-left @3xl:table">
            <caption className="sr-only">Movimientos de stock, más recientes primero</caption>
            <thead>
              <tr className="border-b-2 border-line-strong text-sm text-muted">
                <th scope="col" className="py-2 pr-3">Fecha y hora</th>
                <th scope="col" className="py-2 pr-3">Insumo</th>
                <th scope="col" className="py-2 pr-3">Tipo</th>
                <th scope="col" className="py-2 pr-3 text-right">Cantidad</th>
                <th scope="col" className="py-2 pr-3">Usuario</th>
                <th scope="col" className="py-2">Detalle</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id} className="border-b border-line align-top hover:bg-surface-2">
                  <td className="py-3 pr-3 tabular-nums">{formatDateTime(m.createdAt)}</td>
                  <th scope="row" className="py-3 pr-3 font-semibold">{m.supplyName}</th>
                  <td className="py-3 pr-3"><TypeLabel type={m.type} /></td>
                  <td className="py-3 pr-3 text-right font-semibold tabular-nums">{formatDelta(m.qty, m.unit)}</td>
                  <td className="py-3 pr-3">{m.userName ?? "—"}</td>
                  <td className="py-3"><Detail m={m} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="flex flex-col gap-3 @3xl:hidden">
            {rows.map((m) => (
              <li key={m.id} className="flex flex-col gap-1.5 rounded-lg border border-line bg-surface p-4 shadow-1">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold">{m.supplyName}</span>
                  <span className="text-lg font-bold tabular-nums">{formatDelta(m.qty, m.unit)}</span>
                </div>
                <div className="flex items-center justify-between gap-2 text-sm">
                  <TypeLabel type={m.type} />
                  <span className="tabular-nums text-muted">{formatDateTime(m.createdAt)}</span>
                </div>
                <p className="text-sm text-muted">{m.userName ?? "—"}</p>
                <div className="text-sm"><Detail m={m} /></div>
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
        </>
      )}
    </section>
  );
}

function TypeLabel({ type }: { type: keyof typeof TYPE_LABEL }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-line-strong bg-surface-2 px-2.5 py-0.5 text-sm font-semibold">
      <span aria-hidden>{TYPE_ICON[type]}</span>
      {TYPE_LABEL[type]}
    </span>
  );
}

function Detail({ m }: { m: { note: string; invoiceId: string | null; invoiceLabel: string | null } }) {
  return (
    <>
      {m.invoiceId && (
        <Link href={`/panel/facturas/${m.invoiceId}`} className="inline-flex min-h-11 items-center font-mono font-semibold text-primary-text underline">
          Factura {m.invoiceLabel}
        </Link>
      )}
      {m.note && <p className={cn("text-muted", m.invoiceId && "text-sm")}>{m.note}</p>}
      {!m.invoiceId && !m.note && <span className="text-muted">—</span>}
    </>
  );
}

function PageLink({ filters, page, disabled, children }: { filters: HistoryFilters; page: number; disabled: boolean; children: React.ReactNode }) {
  const cls = "inline-flex min-h-11 items-center rounded-md border border-line-strong px-4 font-semibold";
  if (disabled) return <span aria-disabled="true" className={`${cls} opacity-50`}>{children}</span>;
  return <Link href={`/panel/inventario${historyQuery({ ...filters, page })}`} className={`${cls} hover:bg-surface-2`}>{children}</Link>;
}

async function RecipesTab({ productId, canEdit }: { productId: string; canEdit: boolean }) {
  let productsList, supplies, recipe;
  try {
    [productsList, supplies] = await Promise.all([listProductsWithRecipeStatus({ db }), listSupplies({ db })]);
    const selected = productsList.find((p) => p.productId === productId);
    recipe = selected ? await getRecipe({ db }, selected.productId) : [];
  } catch (e) {
    console.error("cargar recetas falló", e);
    return loadError("las recetas");
  }
  if (productsList.length === 0) return <EmptyState title="Aún no hay productos" description="Crea productos en el catálogo para definir sus recetas." />;
  const selected = productsList.find((p) => p.productId === productId) ?? null;
  const missing = productsList.filter((p) => p.active && !p.hasRecipe).length;
  return (
    <section aria-label="Recetas" className="grid gap-5 lg:grid-cols-[minmax(0,20rem)_1fr]">
      <div>
        <p className="mb-2 text-sm text-muted" aria-live="polite">
          {missing === 0 ? "Todos los productos activos tienen receta." : `${missing} ${missing === 1 ? "producto activo sin receta" : "productos activos sin receta"}.`}
        </p>
        <nav aria-label="Productos" className="max-h-96 overflow-y-auto rounded-lg border border-line lg:max-h-[32rem]">
          <ul className="divide-y divide-line">
            {productsList.map((p) => (
              <li key={p.productId}>
                <Link
                  href={`/panel/inventario?tab=recetas&product=${encodeURIComponent(p.productId)}`}
                  aria-current={p.productId === productId ? "page" : undefined}
                  className={cn("flex min-h-11 items-center justify-between gap-2 px-3 py-2 hover:bg-surface-2", p.productId === productId && "bg-surface-2 font-bold")}
                >
                  <span>
                    {p.name}
                    {!p.active && <span className="ml-1 text-sm text-muted">(inactivo)</span>}
                    <span className="block text-sm font-normal text-muted">{p.categoryName}</span>
                  </span>
                  {p.hasRecipe ? (
                    <span className="whitespace-nowrap text-sm text-muted">{p.itemCount} {p.itemCount === 1 ? "insumo" : "insumos"}</span>
                  ) : (
                    <span className="whitespace-nowrap rounded-full border border-warning bg-warning-bg px-2 py-0.5 text-sm font-semibold text-warning">⚠ Sin receta</span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <div>
        {selected ? (
          <>
            <h2 className="mb-1 font-display text-xl font-semibold">{selected.name}</h2>
            <p className="mb-3 text-sm text-muted">Insumos que consume cada unidad vendida (en la unidad base de cada insumo).</p>
            <RecipeEditor key={selected.productId} productId={selected.productId} productName={selected.name} recipe={recipe} supplies={supplies} canEdit={canEdit} />
          </>
        ) : (
          <EmptyState title="Elige un producto" description="Selecciona un producto de la lista para ver o editar su receta." />
        )}
      </div>
    </section>
  );
}
