"use client";

import Image from "next/image";
import { useMemo, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ProductVisual } from "@/components/product-visual";
import { EmptyState } from "@/components/ui/feedback";
import { formatCents } from "@/components/ui/format";
import { cn } from "@/components/ui/cn";
import type { CatalogProduct } from "@/lib/services/catalog";
import { setProductActiveAction } from "./actions";
import { CategoriesDialog } from "./category-dialog";
import { ProductDialog, type ProductTarget } from "./product-dialog";
import { NO_RECIPE_NOTICE, showNoRecipeNotice } from "./recipe-notice";
import type { CategoryOption } from "./types";

type Filter = "todos" | "activos" | "inactivos";
const FILTERS: [Filter, string][] = [
  ["todos", "Todos"],
  ["activos", "Activos"],
  ["inactivos", "Inactivos"],
];

const chip = (on: boolean) =>
  cn(
    "inline-flex min-h-11 items-center rounded-pill border px-4 text-base font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus",
    on ? "border-transparent bg-primary text-on-primary" : "border-line-strong bg-surface text-ink hover:bg-surface-2",
  );

export function CatalogoView({
  products,
  categories,
  canEdit,
  canPrice,
}: {
  products: CatalogProduct[];
  categories: CategoryOption[];
  canEdit: boolean;
  canPrice: boolean;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("todos");
  const [tab, setTab] = useState<string>("all");
  const [target, setTarget] = useState<ProductTarget>(null);
  const [catsOpen, setCatsOpen] = useState(false);
  const [confirm, setConfirm] = useState<CatalogProduct | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startToggle] = useTransition();

  const q = query.trim().toLocaleLowerCase("es");
  const visible = useMemo(
    () =>
      products.filter(
        (p) =>
          (tab === "all" || p.categoryId === tab) &&
          (filter === "todos" || (filter === "activos") === p.active) &&
          (q === "" || p.name.toLocaleLowerCase("es").includes(q) || p.description.toLocaleLowerCase("es").includes(q)),
      ),
    [products, tab, filter, q],
  );
  const shownCategories = categories.filter((c) => tab === "all" || c.id === tab);

  const done = (text: string) => {
    setNotice({ ok: true, text });
    setTarget(null);
    setCatsOpen(false);
  };

  function toggle(p: CatalogProduct) {
    if (pending) return;
    startToggle(async () => {
      const r = await setProductActiveAction(p.id, !p.active);
      setNotice({ ok: r.ok, text: r.message });
      setConfirm(null);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="flex-1 text-2xl font-bold">Catálogo</h1>
        {canEdit ? (
          <>
            <Button variant="secondary" onClick={() => setCatsOpen(true)}>
              Categorías
            </Button>
            <Button onClick={() => setTarget({ categoryId: tab === "all" ? undefined : tab })} disabled={categories.length === 0}>
              Nuevo producto
            </Button>
          </>
        ) : (
          <p className="rounded-pill bg-surface-2 px-4 py-2 text-sm font-semibold text-ink" role="note">
            Solo lectura: el catálogo y los precios los edita un administrador.
          </p>
        )}
      </div>

      <div aria-live="polite" role="status" className="empty:hidden">
        {notice && (
          <p className={cn("rounded-md p-3 text-base font-semibold", notice.ok ? "bg-success-bg text-success" : "bg-error-bg text-error")}>
            {notice.ok ? "Listo. " : "No se pudo. "}
            {notice.text}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-56 flex-1 flex-col gap-1.5">
          <label htmlFor="cat-search" className="text-sm font-semibold">
            Buscar producto
          </label>
          <input
            id="cat-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nombre o descripción"
            className="min-h-11 w-full rounded-md border border-line-strong bg-surface px-3 text-base text-ink placeholder:text-muted focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus"
          />
        </div>
        <div role="group" aria-label="Filtrar por estado" className="flex flex-wrap gap-2">
          {FILTERS.map(([v, l]) => (
            <button key={v} type="button" aria-pressed={filter === v} onClick={() => setFilter(v)} className={chip(filter === v)}>
              {l}
            </button>
          ))}
        </div>
      </div>

      <div role="group" aria-label="Filtrar por categoría" className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={tab === "all"} onClick={() => setTab("all")} className={chip(tab === "all")}>
          Todas ({products.length})
        </button>
        {categories.map((c) => (
          <button key={c.id} type="button" aria-pressed={tab === c.id} onClick={() => setTab(c.id)} className={chip(tab === c.id)}>
            {c.name} ({products.filter((p) => p.categoryId === c.id).length})
          </button>
        ))}
      </div>

      {products.length === 0 ? (
        <EmptyState
          title="Aún no hay productos"
          description={canEdit ? "Cree la primera categoría y el primer producto." : "Un administrador debe cargar el catálogo."}
        />
      ) : visible.length === 0 ? (
        <EmptyState title="Sin resultados" description="Ningún producto coincide con la búsqueda o los filtros." />
      ) : (
        shownCategories.map((c) => {
          const rows = visible.filter((p) => p.categoryId === c.id);
          if (rows.length === 0) return null;
          return (
            <section key={c.id} aria-labelledby={`sec-${c.id}`} className="flex flex-col gap-2">
              <h2 id={`sec-${c.id}`} className="font-display text-xl font-semibold">
                {c.name}
              </h2>
              <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {rows.map((p) => (
                  <li key={p.id} className={cn("flex gap-3 rounded-lg border border-line bg-surface p-3", !p.active && "opacity-80")}>
                    <div className="relative size-20 shrink-0 overflow-hidden rounded-md bg-surface-2">
                      {p.imageUrl ? (
                        <Image src={p.imageUrl} alt={`Foto de ${p.name}`} fill sizes="80px" unoptimized className="object-cover" />
                      ) : (
                        <ProductVisual name={p.name} categoryKind={c.kind} className="size-full" />
                      )}
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <p className="truncate font-semibold">{p.name}</p>
                      {p.description && <p className="line-clamp-2 text-sm text-muted">{p.description}</p>}
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold">{formatCents(p.priceCents)}</span>
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-pill px-2 py-0.5 text-sm font-semibold",
                            p.active ? "bg-success-bg text-success" : "bg-surface-2 text-ink",
                          )}
                        >
                          <span aria-hidden>{p.active ? "●" : "○"}</span>
                          {p.active ? "Activo" : "Inactivo"}
                        </span>
                      </div>
                      {showNoRecipeNotice(p) && (
                        <p className="rounded-md border border-warning bg-warning-bg px-2 py-1 text-sm font-semibold text-warning" role="note">
                          <span aria-hidden>⚠ </span>
                          {NO_RECIPE_NOTICE}
                        </p>
                      )}
                      {canEdit && (
                        <div className="mt-1 flex flex-wrap gap-2">
                          <Button variant="secondary" onClick={() => setTarget(p)} aria-label={`Editar ${p.name}`}>
                            Editar
                          </Button>
                          <Button variant="ghost" onClick={() => setConfirm(p)} aria-label={`${p.active ? "Desactivar" : "Activar"} ${p.name}`}>
                            {p.active ? "Desactivar" : "Activar"}
                          </Button>
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}

      {canEdit && (
        <>
          <ProductDialog target={target} categories={categories} canPrice={canPrice} onClose={() => setTarget(null)} onDone={done} />
          <CategoriesDialog open={catsOpen} categories={categories} onClose={() => setCatsOpen(false)} onDone={done} />
          <Dialog
            open={confirm !== null}
            onClose={pending ? undefined : () => setConfirm(null)}
            title={confirm?.active ? "¿Desactivar producto?" : "¿Activar producto?"}
            description={
              confirm?.active
                ? `"${confirm.name}" dejará de aparecer en el punto de venta y en el sitio público. Las ventas pasadas no cambian.`
                : confirm
                  ? `"${confirm.name}" volverá a estar disponible para la venta.`
                  : undefined
            }
          >
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setConfirm(null)} disabled={pending}>
                Cancelar
              </Button>
              <Button variant={confirm?.active ? "danger" : "primary"} loading={pending} onClick={() => confirm && toggle(confirm)}>
                {confirm?.active ? "Desactivar" : "Activar"}
              </Button>
            </div>
          </Dialog>
        </>
      )}
    </div>
  );
}
