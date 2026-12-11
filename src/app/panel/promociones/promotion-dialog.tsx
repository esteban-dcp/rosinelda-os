"use client";

import Image from "next/image";
import { useId, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { formatCents } from "@/components/ui/format";
import { parseMoneyToCents } from "@/lib/domain/money";
import type { PromotionRow } from "@/lib/services/promotions";
import { createPromotionAction, updatePromotionAction } from "./actions";
import { fromLocalInput, toLocalInput } from "./promo-format";
import { PosExample, SitePreview } from "./promo-preview";
import type { PromoCategory, PromoProduct } from "./types";

/** `null` = cerrado; `{}` sin id = promoción nueva. */
export type PromoTarget = PromotionRow | { id?: undefined } | null;

type Upload = { state: "idle" } | { state: "uploading" } | { state: "error"; message: string };
const MAX_BYTES = 6 * 1024 * 1024;

export function PromotionDialog(props: {
  target: PromoTarget;
  products: PromoProduct[];
  categories: PromoCategory[];
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const { target, onClose } = props;
  return (
    <Dialog open={target !== null} onClose={onClose} title={target?.id ? "Editar promoción" : "Nueva promoción"} className="max-w-3xl">
      {target && <PromotionForm key={target.id ?? "nueva"} {...props} target={target} />}
    </Dialog>
  );
}

const control =
  "min-h-11 w-full rounded-md border border-line-strong bg-surface px-3 text-base text-ink focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus";

/** Porcentaje: hasta 3 dígitos y 2 decimales, con coma o punto. */
function parsePercent(s: string): number | null {
  const m = /^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(s.trim());
  if (!m) return null;
  const n = Number(`${m[1]}.${m[2] ?? "0"}`);
  return n > 0 && n <= 100 ? n : null;
}

function PromotionForm({
  target,
  products,
  categories,
  onClose,
  onDone,
}: {
  target: NonNullable<PromoTarget>;
  products: PromoProduct[];
  categories: PromoCategory[];
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const existing = target.id ? (target as PromotionRow) : null;
  const uid = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(existing?.name ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [kind, setKind] = useState<"percent" | "fixed">(existing?.kind ?? "percent");
  const [valueText, setValueText] = useState(
    existing ? (existing.kind === "percent" ? String(existing.value).replace(".", ",") : (existing.value / 100).toFixed(2).replace(".", ",")) : "",
  );
  const [scope, setScope] = useState<"product" | "category" | "all">(existing?.scope ?? "product");
  const [productId, setProductId] = useState(existing?.productId ?? "");
  const [categoryId, setCategoryId] = useState(existing?.categoryId ?? "");
  const [startsAt, setStartsAt] = useState(toLocalInput(existing?.startsAt ?? null));
  const [endsAt, setEndsAt] = useState(toLocalInput(existing?.endsAt ?? null));
  const [active, setActive] = useState(existing?.active ?? true);
  const [showOnSite, setShowOnSite] = useState(existing?.showOnSite ?? true);
  const [imageUrl, setImageUrl] = useState<string | null>(existing?.imageUrl ?? null);
  const [upload, setUpload] = useState<Upload>({ state: "idle" });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const value = kind === "percent" ? parsePercent(valueText) : parseMoneyToCents(valueText);
  const valueError =
    valueText.trim() !== "" && (value === null || value < 1)
      ? kind === "percent"
        ? "Use un porcentaje entre 0,01 y 100 (máximo 2 decimales)."
        : "Use un monto válido mayor que cero, p. ej. 0,50."
      : undefined;
  const startMs = fromLocalInput(startsAt);
  const endMs = fromLocalInput(endsAt);
  const dateError =
    startMs === undefined || endMs === undefined
      ? "Fecha no válida."
      : startMs !== null && endMs !== null && startMs > endMs
        ? "La fecha de fin no puede ser anterior a la de inicio."
        : undefined;
  const busy = pending || upload.state === "uploading";
  const targetOk = scope === "all" || (scope === "product" ? productId !== "" : categoryId !== "");
  const valid = name.trim().length >= 2 && value !== null && value >= 1 && !dateError && targetOk;

  const productOptions = products.filter((p) => p.active || p.id === existing?.productId);
  const scopeName =
    scope === "product" ? (products.find((p) => p.id === productId)?.name ?? null) : scope === "category" ? (categories.find((c) => c.id === categoryId)?.name ?? null) : null;
  const preview = {
    id: existing?.id ?? "vista-previa",
    name: name.trim(),
    description: description.trim(),
    kind,
    value: value ?? 0,
    scope,
    productId: scope === "product" ? productId || null : null,
    categoryId: scope === "category" ? categoryId || null : null,
    scopeName,
    endsAt: endMs ?? null,
    imageUrl,
  };

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_BYTES) return setUpload({ state: "error", message: "La imagen pesa más de 6 MB." });
    setUpload({ state: "uploading" });
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("name", name || "promocion");
      const res = await fetch("/panel/promociones/upload", { method: "POST", body });
      const json = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !json.url) throw new Error(json.error ?? "No se pudo subir la imagen.");
      setImageUrl(json.url);
      setUpload({ state: "idle" });
    } catch (e) {
      setUpload({ state: "error", message: e instanceof Error ? e.message : "No se pudo subir la imagen." });
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!valid || value === null) {
      setError("Revise los campos marcados.");
      return;
    }
    setError(null);
    start(async () => {
      const payload = {
        name,
        description,
        kind,
        value,
        scope,
        productId: scope === "product" ? productId : null,
        categoryId: scope === "category" ? categoryId : null,
        startsAt: startMs,
        endsAt: endMs,
        active,
        showOnSite,
        imageUrl,
      };
      const r = existing ? await updatePromotionAction(existing.id, payload) : await createPromotionAction(payload);
      if (r.ok) onDone(r.message);
      else setError(r.message);
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-6 md:grid-cols-[1fr_18rem]" noValidate>
      <div className="flex min-w-0 flex-col gap-4">
        <Field label="Nombre" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required autoComplete="off" />
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${uid}-desc`} className="text-sm font-semibold">
            Descripción <span className="font-normal text-muted">(opcional)</span>
          </label>
          <textarea
            id={`${uid}-desc`}
            rows={2}
            maxLength={300}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-md border border-line-strong bg-surface p-3 text-base text-ink focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${uid}-kind`} className="text-sm font-semibold">
              Tipo de descuento
            </label>
            <select
              id={`${uid}-kind`}
              className={control}
              value={kind}
              onChange={(e) => {
                setKind(e.target.value as "percent" | "fixed");
                setValueText("");
              }}
            >
              <option value="percent">Porcentaje (%)</option>
              <option value="fixed">Monto fijo por unidad (USD)</option>
            </select>
          </div>
          <Field
            label={kind === "percent" ? "Porcentaje (%)" : "Descuento por unidad (USD)"}
            inputMode="decimal"
            placeholder={kind === "percent" ? "20" : "0,50"}
            value={valueText}
            onChange={(e) => setValueText(e.target.value)}
            error={valueError}
            hint={
              value !== null && value >= 1
                ? kind === "percent"
                  ? <>Se descontará <strong>{String(value).replace(".", ",")} %</strong> del subtotal</>
                  : <>Se descontarán <strong>{formatCents(value)}</strong> por cada unidad</>
                : kind === "percent"
                  ? "Entre 0,01 y 100; admite 2 decimales."
                  : "Ejemplo: 0,50"
            }
            required
            autoComplete="off"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${uid}-scope`} className="text-sm font-semibold">
              Aplica a
            </label>
            <select id={`${uid}-scope`} className={control} value={scope} onChange={(e) => setScope(e.target.value as typeof scope)}>
              <option value="product">Un producto</option>
              <option value="category">Una categoría</option>
              <option value="all">Todo el menú</option>
            </select>
          </div>
          {scope === "product" && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${uid}-prod`} className="text-sm font-semibold">
                Producto
              </label>
              <select id={`${uid}-prod`} className={control} value={productId} onChange={(e) => setProductId(e.target.value)} required>
                <option value="">Elija un producto…</option>
                {categories.map((c) => {
                  const list = productOptions.filter((p) => p.categoryId === c.id);
                  return list.length === 0 ? null : (
                    <optgroup key={c.id} label={c.name}>
                      {list.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({formatCents(p.priceCents)})
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
              </select>
            </div>
          )}
          {scope === "category" && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${uid}-catg`} className="text-sm font-semibold">
                Categoría
              </label>
              <select id={`${uid}-catg`} className={control} value={categoryId} onChange={(e) => setCategoryId(e.target.value)} required>
                <option value="">Elija una categoría…</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-2 text-sm font-semibold">
            Vigencia <span className="font-normal text-muted">(hora de Guayaquil; vacío = sin límite; ambos extremos incluidos)</span>
          </legend>
          <Field label="Inicio" type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
          <Field label="Fin" type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} error={dateError} />
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-semibold">
            Imagen <span className="font-normal text-muted">(opcional)</span>
          </legend>
          <div className="flex items-center gap-3">
            <div className="relative size-24 shrink-0 overflow-hidden rounded-md bg-surface-2">
              {imageUrl ? (
                <Image src={imageUrl} alt="Vista previa de la imagen de la promoción" fill sizes="96px" unoptimized className="object-cover" />
              ) : (
                <span className="flex size-full items-center justify-center p-2 text-center text-xs text-muted">Sin imagen</span>
              )}
            </div>
            <div className="flex flex-col items-start gap-2">
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                aria-label="Archivo de imagen"
                onChange={(e) => void onFile(e.target.files?.[0])}
                disabled={busy}
              />
              <Button variant="secondary" onClick={() => fileRef.current?.click()} loading={upload.state === "uploading"} disabled={busy}>
                {imageUrl ? "Cambiar imagen" : "Subir imagen"}
              </Button>
              {imageUrl && (
                <Button variant="ghost" onClick={() => setImageUrl(null)} disabled={busy}>
                  Quitar imagen
                </Button>
              )}
              <p className="text-sm text-muted">JPEG, PNG o WebP, hasta 6 MB.</p>
            </div>
          </div>
          <p aria-live="polite" className="min-h-5 text-sm">
            {upload.state === "uploading" && "Subiendo y optimizando imagen…"}
            {upload.state === "error" && <span role="alert" className="font-semibold text-error">{upload.message}</span>}
          </p>
        </fieldset>

        <label className="flex min-h-11 items-center gap-3 text-base font-semibold">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="size-5 shrink-0 accent-[var(--primary-strong)]" />
          Activa (se aplica en el punto de venta mientras esté vigente)
        </label>
        <label className="flex min-h-11 items-center gap-3 text-base font-semibold">
          <input type="checkbox" checked={showOnSite} onChange={(e) => setShowOnSite(e.target.checked)} className="size-5 shrink-0 accent-[var(--primary-strong)]" />
          Mostrar en el sitio público
        </label>

        {error && (
          <p role="alert" className="rounded-md bg-error-bg p-3 text-base font-semibold text-error">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancelar
          </Button>
          <Button type="submit" loading={pending} disabled={busy || !valid}>
            {existing ? "Guardar cambios" : "Crear promoción"}
          </Button>
        </div>
      </div>

      <aside aria-label="Vista previa" className="flex min-w-0 flex-col gap-3 md:sticky md:top-0 md:self-start">
        <h3 className="font-display text-lg font-semibold">Así se verá en el sitio</h3>
        {showOnSite ? (
          <SitePreview promo={preview} />
        ) : (
          <p className="rounded-md bg-surface-2 p-3 text-sm text-muted">No se mostrará en el sitio público (solo descontará en caja).</p>
        )}
        <h3 className="font-display text-lg font-semibold">Efecto en el POS</h3>
        {value !== null && value >= 1 && targetOk ? (
          <PosExample promo={preview} products={products} className="rounded-md bg-surface-2 p-3 text-sm text-muted" />
        ) : (
          <p className="rounded-md bg-surface-2 p-3 text-sm text-muted">Complete el descuento y el alcance para ver un ejemplo.</p>
        )}
      </aside>
    </form>
  );
}
