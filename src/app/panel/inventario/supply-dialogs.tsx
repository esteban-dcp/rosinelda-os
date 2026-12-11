"use client";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import type { SupplyRow } from "@/lib/services/inventory";
import { adjustStockAction, createSupplyAction, receiveStockAction, updateSupplyAction } from "./actions";
import { formatQty, UNIT_LABEL } from "./format";
import type { ActionResult } from "./inventario-core";

const selectCls =
  "min-h-11 w-full rounded-md border border-line-strong bg-surface px-3 text-base text-ink focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus";
const textareaCls =
  "w-full rounded-md border border-line-strong bg-surface p-3 text-base text-ink focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus aria-[invalid=true]:border-error";

/** Entero sin signo o con signo opcional; null si no es un entero válido (nada de decimales). */
function parseInteger(raw: string, signed = false): number | null {
  const t = raw.trim().replace(/[.\s]/g, "");
  if (!(signed ? /^[+-]?\d{1,10}$/ : /^\d{1,10}$/).test(t)) return null;
  return Number(t);
}

type Run = () => Promise<ActionResult<object>>;

/** Envoltorio común: validación local, estado de carga, error visible y refresco al guardar. */
function useSubmit(onDone: (message: string) => void) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  function submit(e: FormEvent, validate: () => string | null, run: Run) {
    e.preventDefault();
    const problem = validate();
    if (problem) return setError(problem);
    setError(null);
    start(async () => {
      try {
        const r = await run();
        if (!r.ok) {
          setError(r.message);
          if (r.status === 401 || r.status === 403) router.refresh();
          return;
        }
        onDone(r.message);
        router.refresh();
      } catch {
        setError("No se pudo completar la operación. Revisa tu conexión e inténtalo de nuevo.");
      }
    });
  }
  return { error, setError, pending, submit };
}

function Shell(props: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  pending: boolean;
  error: string | null;
  submitLabel: string;
  onSubmit: (e: FormEvent) => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <Dialog open={props.open} title={props.title} description={props.description} onClose={() => !props.pending && props.onClose()}>
      <form onSubmit={props.onSubmit} noValidate className="flex flex-col gap-3">
        {props.children}
        {props.error && (
          <p id={`${id}-err`} role="alert" className="rounded-md bg-error-bg p-3 font-semibold text-error">
            {props.error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={props.onClose} disabled={props.pending}>
            Cancelar
          </Button>
          <Button type="submit" loading={props.pending}>
            {props.submitLabel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function SupplySelect({ supplies, value, onChange, disabled }: { supplies: SupplyRow[]; value: string; onChange: (v: string) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        Insumo
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} className={selectCls}>
        {supplies.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name} ({formatQty(s.stockQty, s.unit)})
          </option>
        ))}
      </select>
    </div>
  );
}

type Common = { open: boolean; supplies: SupplyRow[]; supplyId: string; onClose: () => void; onDone: (message: string) => void };

/** Se monta siempre; el padre cambia `key` al abrir para reiniciar el formulario. */
export function ReceiveDialog({ open, supplies, supplyId, initialQty, onClose, onDone }: Common & { initialQty?: number }) {
  const [sel, setSel] = useState(supplyId);
  const [qty, setQty] = useState(initialQty ? String(initialQty) : "");
  const [note, setNote] = useState("");
  const f = useSubmit(onDone);
  const noteId = useId();
  const supply = supplies.find((s) => s.id === sel);
  return (
    <Shell
      open={open}
      title="Registrar ingreso"
      description="Suma mercadería recibida al stock del insumo. Queda anotado en el historial."
      onClose={onClose}
      pending={f.pending}
      error={f.error}
      submitLabel="Registrar ingreso"
      onSubmit={(e) => {
        const n = parseInteger(qty);
        f.submit(e, () => (n === null || n < 1 ? "Ingresa una cantidad entera mayor que 0 (sin decimales)." : null), () =>
          receiveStockAction({ supplyId: sel, qty: n, note }),
        );
      }}
    >
      <SupplySelect supplies={supplies} value={sel} onChange={setSel} />
      <Field label={`Cantidad recibida${supply ? ` (${supply.unit})` : ""}`} inputMode="numeric" autoComplete="off" value={qty} onChange={(e) => setQty(e.target.value)} hint="Número entero en la unidad base." required />
      <div className="flex flex-col gap-1.5">
        <label htmlFor={noteId} className="text-sm font-semibold">
          Nota (opcional)
        </label>
        <textarea id={noteId} rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} className={textareaCls} placeholder="Proveedor, nº de factura…" />
      </div>
    </Shell>
  );
}

export function AdjustDialog({ open, supplies, supplyId, onClose, onDone }: Common) {
  const [sel, setSel] = useState(supplyId);
  const [mode, setMode] = useState<"delta" | "absolute">("delta");
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const f = useSubmit(onDone);
  const rid = useId();
  const supply = supplies.find((s) => s.id === sel);
  return (
    <Shell
      open={open}
      title="Ajustar stock"
      description="Corrige diferencias (mermas, conteo físico). El motivo es obligatorio y el stock nunca puede quedar negativo."
      onClose={onClose}
      pending={f.pending}
      error={f.error}
      submitLabel="Guardar ajuste"
      onSubmit={(e) => {
        const n = parseInteger(value, mode === "delta");
        f.submit(
          e,
          () => {
            if (n === null) return "Ingresa un número entero (sin decimales).";
            if (mode === "delta" && n === 0) return "El ajuste debe ser distinto de 0.";
            if (mode === "delta" && supply && supply.stockQty + n < 0) return `El stock no puede quedar negativo: hay ${formatQty(supply.stockQty, supply.unit)}.`;
            if (reason.trim().length < 5) return "El motivo debe tener al menos 5 caracteres.";
            return null;
          },
          () => adjustStockAction({ supplyId: sel, mode, value: n, reason }),
        );
      }}
    >
      <SupplySelect supplies={supplies} value={sel} onChange={setSel} />
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-sm font-semibold">Tipo de ajuste</legend>
        {(
          [
            ["delta", "Sumar o restar (usa − para restar)"],
            ["absolute", "Contar: indicar el stock real"],
          ] as const
        ).map(([m, label]) => (
          <label key={m} className="flex min-h-11 items-center gap-2">
            <input type="radio" name="mode" value={m} checked={mode === m} onChange={() => setMode(m)} className="size-5" />
            {label}
          </label>
        ))}
      </fieldset>
      <Field label={mode === "delta" ? `Cambio${supply ? ` (${supply.unit})` : ""}` : `Stock real contado${supply ? ` (${supply.unit})` : ""}`} inputMode={mode === "delta" ? "text" : "numeric"} autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} hint={mode === "delta" ? "Ej.: -200 resta 200; 50 suma 50." : "El stock pasa a este valor."} required />
      <div className="flex flex-col gap-1.5">
        <label htmlFor={rid} className="text-sm font-semibold">
          Motivo (obligatorio)
        </label>
        <textarea id={rid} rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className={textareaCls} required />
        <span className="text-sm text-muted">Mínimo 5 caracteres. {reason.length}/300</span>
      </div>
    </Shell>
  );
}

/** Crear (`supply` null) o editar un insumo. El stock solo se mueve con ingresos y ajustes. */
export function SupplyFormDialog({ open, supply, onClose, onDone }: { open: boolean; supply: SupplyRow | null; onClose: () => void; onDone: (m: string) => void }) {
  const [name, setName] = useState(supply?.name ?? "");
  const [unit, setUnit] = useState<string>(supply?.unit ?? "g");
  const [min, setMin] = useState(String(supply?.minQty ?? 0));
  const [cost, setCost] = useState(String(supply?.costPerUnitMilliCents ?? 0));
  const [initial, setInitial] = useState("0");
  const f = useSubmit(onDone);
  const unitId = useId();
  return (
    <Shell
      open={open}
      title={supply ? `Editar ${supply.name}` : "Nuevo insumo"}
      description={supply ? "El stock no se edita aquí: usa Registrar ingreso o Ajustar." : undefined}
      onClose={onClose}
      pending={f.pending}
      error={f.error}
      submitLabel={supply ? "Guardar cambios" : "Crear insumo"}
      onSubmit={(e) => {
        const m = parseInteger(min);
        const c = parseInteger(cost);
        const i = parseInteger(initial);
        f.submit(
          e,
          () => {
            if (name.trim().length < 2) return "El nombre debe tener al menos 2 caracteres.";
            if (m === null) return "El mínimo debe ser un entero de 0 o más.";
            if (c === null) return "El costo debe ser un entero de 0 o más.";
            if (!supply && i === null) return "El stock inicial debe ser un entero de 0 o más.";
            return null;
          },
          () =>
            supply
              ? updateSupplyAction({ supplyId: supply.id, name, unit, minQty: m, costPerUnitMilliCents: c })
              : createSupplyAction({ name, unit, minQty: m, costPerUnitMilliCents: c, initialStock: i }),
        );
      }}
    >
      <Field label="Nombre" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="off" required />
      <div className="flex flex-col gap-1.5">
        <label htmlFor={unitId} className="text-sm font-semibold">
          Unidad base
        </label>
        <select id={unitId} value={unit} onChange={(e) => setUnit(e.target.value)} className={selectCls}>
          {Object.entries(UNIT_LABEL).map(([u, l]) => (
            <option key={u} value={u}>
              {l}
            </option>
          ))}
        </select>
      </div>
      <Field label={`Stock mínimo (${unit})`} inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value)} hint="Por debajo de este valor se muestra la alerta." />
      {!supply && <Field label={`Stock inicial (${unit})`} inputMode="numeric" value={initial} onChange={(e) => setInitial(e.target.value)} hint="Queda registrado como un ingreso." />}
      <Field label={`Costo por cada 1.000 ${unit} (centavos)`} inputMode="numeric" value={cost} onChange={(e) => setCost(e.target.value)} hint="Entero. Ej.: 500 = USD 5,00 por 1.000 g." />
    </Shell>
  );
}
