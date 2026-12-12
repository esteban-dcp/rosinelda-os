"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";
import type { ReorderSuggestion, SupplyRow, SupplyStatus } from "@/lib/services/inventory";
import { formatQty } from "./format";
import { ReorderCard } from "./reorder-card";
import { StockBadge } from "./stock-badge";
import { AdjustDialog, ReceiveDialog, SupplyFormDialog } from "./supply-dialogs";

type Dlg = { kind: "receive" | "adjust" | "edit" | "new"; supplyId: string; qty?: number } | null;
const inputCls = "min-h-11 w-full rounded-md border border-line-strong bg-surface px-3 text-base text-ink placeholder:text-muted";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function SuppliesPanel({
  supplies,
  canEdit,
  canExport = false,
  nowMs,
  suggestions = [],
}: {
  supplies: SupplyRow[];
  canEdit: boolean;
  canExport?: boolean;
  nowMs: number;
  suggestions?: ReorderSuggestion[];
}) {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"" | SupplyStatus>("");
  const [dlg, setDlg] = useState<Dlg>(null);
  const [notice, setNotice] = useState("");
  const [seq, setSeq] = useState(0);

  const shown = useMemo(
    () => supplies.filter((s) => (!status || s.status === status) && (!q.trim() || norm(s.name).includes(norm(q.trim())))),
    [supplies, q, status],
  );
  const close = () => setDlg(null);
  // Cada apertura remonta el formulario (estado limpio) sin desmontar el <dialog> al cerrar.
  const openDlg = (kind: NonNullable<Dlg>["kind"], supplyId: string, qty?: number) => {
    setNotice("");
    setSeq((n) => n + 1);
    setDlg({ kind, supplyId, qty });
  };
  const done = (m: string) => {
    setNotice(m);
    close();
  };
  const first = supplies[0]?.id ?? "";
  const target = (id: string) => supplies.find((s) => s.id === id) ?? null;

  return (
    <section aria-label="Insumos" className="@container">
      <ReorderCard suggestions={suggestions} nowMs={nowMs} canExport={canExport} onRegister={canEdit ? (s) => openDlg("receive", s.supplyId, s.suggestedQty) : undefined} />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="flex min-w-48 flex-1 flex-col gap-1.5 text-sm font-semibold">
          Buscar insumo
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre…" className={inputCls} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Estado
          <select value={status} onChange={(e) => setStatus(e.target.value as "" | SupplyStatus)} className={inputCls}>
            <option value="">Todos</option>
            <option value="bajo">Bajo mínimo</option>
            <option value="agotado">Agotados</option>
            <option value="ok">En stock</option>
          </select>
        </label>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => openDlg("receive", first)} disabled={!first}>
              Registrar ingreso
            </Button>
            <Button variant="secondary" onClick={() => openDlg("new", "")}>
              Nuevo insumo
            </Button>
          </div>
        )}
        {canExport && (
          <a
            href="/panel/exportar/inventario"
            download
            aria-label="Descargar CSV del inventario"
            className="press inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-[0.95rem] border border-line-strong bg-surface px-4 font-semibold text-ink hover:border-ink hover:bg-surface-2 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <span aria-hidden>⭳</span> Descargar CSV
          </a>
        )}
      </div>

      <p className="sr-only" aria-live="polite">
        {shown.length} {shown.length === 1 ? "insumo" : "insumos"} mostrados
      </p>
      {notice && (
        <p role="status" className="mb-4 rounded-md border border-success bg-success-bg p-3 font-semibold text-success">
          {notice}
        </p>
      )}

      {supplies.length === 0 ? (
        <EmptyState title="Aún no hay insumos" description={canEdit ? "Crea el primero con «Nuevo insumo»." : "Un administrador debe crear los insumos."} />
      ) : shown.length === 0 ? (
        <EmptyState title="Ningún insumo coincide" description="Prueba con otro texto o quita el filtro de estado." />
      ) : (
        <>
          <table className="hidden w-full border-collapse text-left @3xl:table">
            <caption className="sr-only">Insumos con su stock actual y mínimo</caption>
            <thead>
              <tr className="border-b-2 border-line-strong text-sm text-muted">
                <th scope="col" className="py-2 pr-3">Insumo</th>
                <th scope="col" className="py-2 pr-3 text-right">Stock actual</th>
                <th scope="col" className="py-2 pr-3 text-right">Mínimo</th>
                <th scope="col" className="py-2 pr-3">Estado</th>
                {canEdit && <th scope="col" className="py-2 text-right">Acciones</th>}
              </tr>
            </thead>
            <tbody>
              {shown.map((s) => (
                <tr key={s.id} className="border-b border-line hover:bg-surface-2">
                  <th scope="row" className="py-3 pr-3 font-semibold">{s.name}</th>
                  <td className="whitespace-nowrap py-3 pr-3 text-right font-semibold tabular-nums">{formatQty(s.stockQty, s.unit)}</td>
                  <td className="whitespace-nowrap py-3 pr-3 text-right tabular-nums text-muted">{formatQty(s.minQty, s.unit)}</td>
                  <td className="py-3 pr-3"><StockBadge status={s.status} /></td>
                  {canEdit && (
                    <td className="py-2">
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" onClick={() => openDlg("receive", s.id)} aria-label={`Registrar ingreso de ${s.name}`}>Ingreso</Button>
                        <Button variant="ghost" onClick={() => openDlg("adjust", s.id)} aria-label={`Ajustar stock de ${s.name}`}>Ajustar</Button>
                        <Button variant="ghost" onClick={() => openDlg("edit", s.id)} aria-label={`Editar ${s.name}`}>Editar</Button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>

          <ul className="flex flex-col gap-3 @3xl:hidden">
            {shown.map((s) => (
              <li key={s.id} className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-4 shadow-1">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold">{s.name}</h3>
                  <StockBadge status={s.status} />
                </div>
                <dl className="grid grid-cols-2 gap-2 text-sm">
                  <div>
                    <dt className="text-muted">Stock actual</dt>
                    <dd className="text-lg font-bold tabular-nums">{formatQty(s.stockQty, s.unit)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Mínimo</dt>
                    <dd className="text-lg tabular-nums">{formatQty(s.minQty, s.unit)}</dd>
                  </div>
                </dl>
                {canEdit && (
                  <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" onClick={() => openDlg("receive", s.id)} aria-label={`Registrar ingreso de ${s.name}`}>Ingreso</Button>
                    <Button variant="secondary" onClick={() => openDlg("adjust", s.id)} aria-label={`Ajustar stock de ${s.name}`}>Ajustar</Button>
                    <Button variant="ghost" onClick={() => openDlg("edit", s.id)} aria-label={`Editar ${s.name}`}>Editar</Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      {canEdit && (
        <>
          <ReceiveDialog key={`r${seq}`} open={dlg?.kind === "receive"} supplies={supplies} supplyId={dlg?.supplyId ?? first} initialQty={dlg?.kind === "receive" ? dlg.qty : undefined} onClose={close} onDone={done} />
          <AdjustDialog key={`a${seq}`} open={dlg?.kind === "adjust"} supplies={supplies} supplyId={dlg?.supplyId ?? first} onClose={close} onDone={done} />
          <SupplyFormDialog key={`s${seq}`} open={dlg?.kind === "edit" || dlg?.kind === "new"} supply={dlg?.kind === "edit" ? target(dlg.supplyId) : null} onClose={close} onDone={done} />
        </>
      )}
    </section>
  );
}
