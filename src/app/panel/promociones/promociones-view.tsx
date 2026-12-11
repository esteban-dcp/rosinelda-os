"use client";

import Image from "next/image";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/feedback";
import type { PromotionRow, PromotionStatus } from "@/lib/services/promotions";
import { deletePromotionAction, setPromotionActiveAction } from "./actions";
import { describePromotion, describeValidity, STATUS_LABEL } from "./promo-format";
import { PosExample } from "./promo-preview";
import { PromotionDialog, type PromoTarget } from "./promotion-dialog";
import type { PromoCategory, PromoProduct } from "./types";

type Filter = "todas" | PromotionStatus;
const FILTERS: Filter[] = ["todas", "vigente", "programada", "vencida", "inactiva"];
const FILTER_LABEL: Record<Filter, string> = { todas: "Todas", ...STATUS_LABEL };

const chip = (on: boolean) =>
  cn(
    "inline-flex min-h-11 items-center rounded-pill border px-4 text-base font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus",
    on ? "border-transparent bg-primary text-on-primary" : "border-line-strong bg-surface text-ink hover:bg-surface-2",
  );

const BADGE: Record<PromotionStatus, { icon: string; cls: string }> = {
  vigente: { icon: "●", cls: "bg-success-bg text-success" },
  programada: { icon: "◷", cls: "bg-warning-bg text-warning" },
  vencida: { icon: "✕", cls: "bg-error-bg text-error" },
  inactiva: { icon: "○", cls: "bg-surface-2 text-ink" },
};

function StatusBadge({ status }: { status: PromotionStatus }) {
  const b = BADGE[status];
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-pill px-2 py-0.5 text-sm font-semibold", b.cls)}>
      <span aria-hidden>{b.icon}</span>
      {STATUS_LABEL[status]}
    </span>
  );
}

export function PromocionesView({
  promotions,
  products,
  categories,
  canEdit,
}: {
  promotions: PromotionRow[];
  products: PromoProduct[];
  categories: PromoCategory[];
  canEdit: boolean;
}) {
  const [filter, setFilter] = useState<Filter>("todas");
  const [target, setTarget] = useState<PromoTarget>(null);
  const [confirmDelete, setConfirmDelete] = useState<PromotionRow | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startAction] = useTransition();

  const visible = promotions.filter((p) => filter === "todas" || p.status === filter);
  const count = (f: Filter) => (f === "todas" ? promotions.length : promotions.filter((p) => p.status === f).length);

  function toggle(p: PromotionRow) {
    if (pending) return;
    startAction(async () => {
      const r = await setPromotionActiveAction(p.id, !p.active);
      setNotice({ ok: r.ok, text: r.message });
    });
  }

  function remove(p: PromotionRow) {
    if (pending) return;
    startAction(async () => {
      const r = await deletePromotionAction(p.id);
      setNotice({ ok: r.ok, text: r.message });
      setConfirmDelete(null);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="flex-1 text-2xl font-bold">Promociones</h1>
        {canEdit ? (
          <Button onClick={() => setTarget({})}>Nueva promoción</Button>
        ) : (
          <p className="rounded-pill bg-surface-2 px-4 py-2 text-sm font-semibold text-ink" role="note">
            Solo lectura: las promociones las edita un administrador.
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

      <div role="group" aria-label="Filtrar por estado" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={chip(filter === f)}>
            {FILTER_LABEL[f]} ({count(f)})
          </button>
        ))}
      </div>

      {promotions.length === 0 ? (
        <EmptyState
          title="Aún no hay promociones"
          description={canEdit ? "Cree la primera: se aplicará en caja y podrá mostrarse en el sitio." : "Un administrador debe crear las promociones."}
        />
      ) : visible.length === 0 ? (
        <EmptyState title="Sin resultados" description="Ninguna promoción tiene ese estado." />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {visible.map((p) => (
            <li key={p.id} className={cn("flex flex-col gap-3 rounded-lg border border-line bg-surface p-4", p.status !== "vigente" && "border-dashed border-line-strong")}>
              <div className="flex gap-3">
                {p.imageUrl && (
                  <div className="relative size-20 shrink-0 overflow-hidden rounded-md bg-surface-2">
                    <Image src={p.imageUrl} alt={`Imagen de ${p.name}`} fill sizes="80px" unoptimized className="object-cover" />
                  </div>
                )}
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <h2 className="font-display text-xl font-semibold">{p.name}</h2>
                  {p.description && <p className="line-clamp-2 text-sm text-muted">{p.description}</p>}
                </div>
              </div>
              <p className="text-base font-semibold">{describePromotion(p)}</p>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={p.status} />
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-pill px-2 py-0.5 text-sm font-semibold",
                    p.showOnSite ? "bg-surface-2 text-ink" : "text-muted",
                  )}
                >
                  <span aria-hidden>{p.showOnSite ? "✓" : "–"}</span>
                  {p.showOnSite ? "Visible en el sitio" : "No visible en el sitio"}
                </span>
              </div>
              <p className="text-sm text-muted">{describeValidity(p)}</p>
              <PosExample
                promo={p}
                products={products}
                className="rounded-md bg-surface-2 p-2 text-sm text-muted"
              />
              {canEdit && (
                <div className="mt-auto flex flex-wrap gap-2">
                  <Button variant="secondary" onClick={() => setTarget(p)} aria-label={`Editar ${p.name}`}>
                    Editar
                  </Button>
                  <Button variant="ghost" onClick={() => toggle(p)} disabled={pending} aria-label={`${p.active ? "Desactivar" : "Activar"} ${p.name}`}>
                    {p.active ? "Desactivar" : "Activar"}
                  </Button>
                  {!p.used && (
                    <Button variant="ghost" onClick={() => setConfirmDelete(p)} disabled={pending} aria-label={`Eliminar ${p.name}`}>
                      Eliminar
                    </Button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {canEdit && (
        <>
          <PromotionDialog
            target={target}
            products={products}
            categories={categories}
            onClose={() => setTarget(null)}
            onDone={(text) => {
              setNotice({ ok: true, text });
              setTarget(null);
            }}
          />
          <Dialog
            open={confirmDelete !== null}
            onClose={pending ? undefined : () => setConfirmDelete(null)}
            title="¿Eliminar promoción?"
            description={confirmDelete ? `"${confirmDelete.name}" se borrará definitivamente (nunca se usó en una venta). Para pausarla, use Desactivar.` : undefined}
          >
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setConfirmDelete(null)} disabled={pending}>
                Cancelar
              </Button>
              <Button variant="danger" loading={pending} onClick={() => confirmDelete && remove(confirmDelete)}>
                Eliminar
              </Button>
            </div>
          </Dialog>
        </>
      )}
    </div>
  );
}
