"use client";

import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Field } from "@/components/ui/field";
import { formatCents } from "@/components/ui/format";
import { CloseIcon, TagIcon } from "@/components/ui/icons";
import { formatBps, MANUAL_DISCOUNT_REASON_MAX, type ManualDiscountInput } from "@/lib/domain/discount";
import { parseDiscountForm } from "./cart";

type Kind = "percent" | "amount";

/**
 * Descuento manual del pedido: selector %/$, valor, motivo y chip del descuento aplicado.
 * `validate` usa las mismas reglas del servidor (base promocionada y tope del cajero); el servidor
 * vuelve a validar al cobrar.
 */
export function DiscountControl({
  applied,
  capLabel,
  error,
  disabled,
  validate,
  onApply,
  onRemove,
}: {
  applied: ManualDiscountInput | null;
  /** "máx. 10 %" para el cajero; null para el administrador (sin tope). */
  capLabel: string | null;
  /** Error del descuento ya aplicado (p. ej. dejó de ser válido al cambiar el pedido). */
  error: string | null;
  disabled: boolean;
  validate: (d: ManualDiscountInput) => string | null;
  onApply: (d: ManualDiscountInput) => void;
  onRemove: () => void;
}) {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>("percent");
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<{ value?: string; reason?: string }>({});

  function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = parseDiscountForm(kind, value, reason);
    if (!parsed.ok) {
      setErrors({ [parsed.field]: parsed.message });
      return;
    }
    const problem = validate(parsed.value);
    if (problem) {
      setErrors({ value: problem });
      return;
    }
    setErrors({});
    onApply(parsed.value);
    setOpen(false);
  }

  function edit() {
    if (applied) {
      setKind(applied.kind);
      setValue(applied.kind === "percent" ? String(applied.bps / 100).replace(".", ",") : (applied.cents / 100).toFixed(2));
      setReason(applied.reason);
    }
    setErrors({});
    setOpen(true);
  }

  const segment =
    "press inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center whitespace-nowrap rounded-pill px-3 font-semibold text-ink has-checked:bg-primary has-checked:text-on-primary has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus";

  if (open) {
    return (
      <form onSubmit={submit} noValidate aria-label="Descuento manual" className="vp-rise flex flex-col gap-3 rounded-[1.1rem] border border-line bg-surface p-3">
        <div className="flex items-baseline justify-between gap-2">
          <p className="font-semibold">Descuento</p>
          <p className="text-sm text-muted">{capLabel ?? "Sin tope (administrador)"}</p>
        </div>
        <fieldset className="flex rounded-pill bg-surface-2 p-0.5">
          <legend className="sr-only">Tipo de descuento</legend>
          <label className={segment}>
            <input type="radio" name={`${uid}-kind`} checked={kind === "percent"} onChange={() => setKind("percent")} className="sr-only" />
            Porcentaje (%)
          </label>
          <label className={segment}>
            <input type="radio" name={`${uid}-kind`} checked={kind === "amount"} onChange={() => setKind("amount")} className="sr-only" />
            Monto ($)
          </label>
        </fieldset>
        <Field
          label={kind === "percent" ? "Porcentaje" : "Monto en dólares"}
          inputMode="decimal"
          autoComplete="off"
          placeholder={kind === "percent" ? "10" : "1.50"}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setErrors((x) => ({ ...x, value: undefined }));
          }}
          error={errors.value}
        />
        <Field
          label="Motivo"
          autoComplete="off"
          maxLength={MANUAL_DISCOUNT_REASON_MAX}
          placeholder="Ej. cliente frecuente"
          hint="Obligatorio, de 3 a 120 caracteres."
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            setErrors((x) => ({ ...x, reason: undefined }));
          }}
          error={errors.reason}
        />
        <div className="flex gap-2">
          <Button type="submit" className="flex-1">
            Aplicar
          </Button>
          <Button variant="secondary" onClick={() => setOpen(false)}>
            Cancelar
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {applied ? (
        <div className={cn("vp-rise flex items-center gap-2 rounded-[1.1rem] p-2 pl-3", error ? "bg-error-bg text-error" : "bg-success-bg text-success")}>
          <TagIcon aria-hidden className="shrink-0" />
          <button
            type="button"
            onClick={edit}
            className="press min-h-11 min-w-0 flex-1 text-left font-semibold focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus"
            aria-label={`Editar descuento: ${describeDiscount(applied)}, motivo ${applied.reason}`}
          >
            <span className="block">{describeDiscount(applied)}</span>
            <span className="block truncate text-sm font-normal">{applied.reason}</span>
          </button>
          <button
            type="button"
            onClick={onRemove}
            aria-label="Quitar descuento"
            className="press inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-surface focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus"
          >
            <CloseIcon aria-hidden />
          </button>
        </div>
      ) : (
        <Button variant="secondary" disabled={disabled} onClick={edit} icon={<TagIcon aria-hidden />} className="justify-between">
          <span>Aplicar descuento</span>
          <span className="text-sm font-normal text-muted">{capLabel ?? "sin tope"}</span>
        </Button>
      )}
      {error && (
        <p role="alert" className="text-sm font-semibold text-error">
          {error} Quite o corrija el descuento para cobrar.
        </p>
      )}
    </div>
  );
}

export function describeDiscount(d: ManualDiscountInput): string {
  return d.kind === "percent" ? `Descuento ${formatBps(d.bps)}` : `Descuento ${formatCents(d.cents)}`;
}
