"use client";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import type { RecipeLine, SupplyRow } from "@/lib/services/inventory";
import { setRecipeAction } from "./actions";
import { formatQty } from "./format";

type Row = { supplyId: string; qty: string };

/** Editor de receta de un producto. Sin permiso 'inventory:edit' se muestra en solo lectura. */
export function RecipeEditor({ productId, productName, recipe, supplies, canEdit }: { productId: string; productName: string; recipe: RecipeLine[]; supplies: SupplyRow[]; canEdit: boolean }) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(recipe.map((r) => ({ supplyId: r.supplyId, qty: String(r.qty) })));
  const [adding, setAdding] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [pending, start] = useTransition();
  const addId = useId();
  const byId = new Map(supplies.map((s) => [s.id, s]));
  const free = supplies.filter((s) => !rows.some((r) => r.supplyId === s.id));

  if (!canEdit) {
    return (
      <div>
        {recipe.length === 0 ? (
          <p className="rounded-md bg-surface-2 p-4 text-muted">Este producto no tiene receta: al venderlo no descuenta insumos.</p>
        ) : (
          <ul className="divide-y divide-line rounded-lg border border-line">
            {recipe.map((r) => (
              <li key={r.supplyId} className="flex items-center justify-between gap-3 p-3">
                <span>{r.name}</span>
                <span className="font-semibold tabular-nums">{formatQty(r.qty, r.unit)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  function save() {
    const items: { supplyId: string; qty: number }[] = [];
    for (const r of rows) {
      const n = /^\d{1,10}$/.test(r.qty.trim()) ? Number(r.qty.trim()) : NaN;
      if (!Number.isSafeInteger(n) || n < 1) {
        setError(`La cantidad de ${byId.get(r.supplyId)?.name ?? "un insumo"} debe ser un entero mayor que 0 (sin decimales).`);
        return;
      }
      items.push({ supplyId: r.supplyId, qty: n });
    }
    setError(null);
    setNotice("");
    start(async () => {
      try {
        const r = await setRecipeAction({ productId, items });
        if (!r.ok) {
          setError(r.message);
          if (r.status === 401 || r.status === 403) router.refresh();
          return;
        }
        setNotice(r.message);
        router.refresh();
      } catch {
        setError("No se pudo guardar la receta. Revisa tu conexión e inténtalo de nuevo.");
      }
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      noValidate
      className="flex flex-col gap-3"
      aria-label={`Receta de ${productName}`}
    >
      {rows.length === 0 ? (
        <p className="rounded-md bg-surface-2 p-4 text-muted">Sin insumos. Agrega los que consume una unidad de este producto.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((r, i) => {
            const s = byId.get(r.supplyId);
            return (
              <li key={r.supplyId} className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface p-3">
                <label htmlFor={`${addId}-q${i}`} className="min-w-32 flex-1 font-semibold">
                  {s?.name ?? "Insumo"}
                </label>
                <input
                  id={`${addId}-q${i}`}
                  inputMode="numeric"
                  autoComplete="off"
                  value={r.qty}
                  onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))}
                  aria-describedby={`${addId}-u${i}`}
                  className="min-h-11 w-28 rounded-md border border-line-strong bg-surface px-3 text-right text-base tabular-nums text-ink focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus"
                />
                <span id={`${addId}-u${i}`} className="w-8 text-muted">{s?.unit}</span>
                <Button variant="ghost" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} aria-label={`Quitar ${s?.name ?? "insumo"} de la receta`}>
                  Quitar
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-wrap items-end gap-2">
        <div className="flex min-w-48 flex-1 flex-col gap-1.5">
          <label htmlFor={`${addId}-add`} className="text-sm font-semibold">Agregar insumo</label>
          <select
            id={`${addId}-add`}
            value={adding}
            onChange={(e) => setAdding(e.target.value)}
            disabled={free.length === 0}
            className="min-h-11 w-full rounded-md border border-line-strong bg-surface px-3 text-base text-ink focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus"
          >
            <option value="">{free.length === 0 ? "No quedan insumos por agregar" : "Elegir…"}</option>
            {free.map((s) => (
              <option key={s.id} value={s.id}>{s.name} ({s.unit})</option>
            ))}
          </select>
        </div>
        <Button
          variant="secondary"
          disabled={!adding}
          onClick={() => {
            setRows((rs) => [...rs, { supplyId: adding, qty: "" }]);
            setAdding("");
          }}
        >
          Agregar
        </Button>
      </div>

      <div aria-live="polite">
        {error && <p role="alert" className="rounded-md bg-error-bg p-3 font-semibold text-error">{error}</p>}
        {notice && <p role="status" className="rounded-md border border-success bg-success-bg p-3 font-semibold text-success">{notice}</p>}
      </div>
      <div className="flex justify-end">
        <Button type="submit" loading={pending}>Guardar receta</Button>
      </div>
    </form>
  );
}
