"use client";

import Image from "next/image";
import { useId, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { formatCents } from "@/components/ui/format";
import { parseMoneyToCents } from "@/lib/domain/money";
import type { CatalogProduct } from "@/lib/services/catalog";
import { createProductAction, updateProductAction } from "./actions";
import { NEW_PRODUCT_RECIPE_NOTE, NO_RECIPE_NOTICE, showNoRecipeNotice } from "./recipe-notice";
import type { CategoryOption } from "./types";

/** `null` = cerrado; `{}` sin id = producto nuevo. */
export type ProductTarget = CatalogProduct | { id?: undefined; categoryId?: string } | null;

type Upload = { state: "idle" } | { state: "uploading" } | { state: "error"; message: string };

const MAX_BYTES = 6 * 1024 * 1024;

export function ProductDialog(props: {
  target: ProductTarget;
  categories: CategoryOption[];
  canPrice: boolean;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const { target, onClose } = props;
  return (
    <Dialog open={target !== null} onClose={onClose} title={target?.id ? "Editar producto" : "Nuevo producto"} className="max-w-xl">
      {target && <ProductForm key={target.id ?? "nuevo"} {...props} target={target} />}
    </Dialog>
  );
}

const select =
  "min-h-11 w-full rounded-md border border-line-strong bg-surface px-3 text-base text-ink focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus";

function ProductForm({
  target,
  categories,
  canPrice,
  onClose,
  onDone,
}: {
  target: NonNullable<ProductTarget>;
  categories: CategoryOption[];
  canPrice: boolean;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const existing = target.id ? (target as CatalogProduct) : null;
  const uid = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(existing?.name ?? "");
  const [categoryId, setCategoryId] = useState(existing?.categoryId ?? target.categoryId ?? categories[0]?.id ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [price, setPrice] = useState(existing ? (existing.priceCents / 100).toFixed(2).replace(".", ",") : "");
  const [imageUrl, setImageUrl] = useState<string | null>(existing?.imageUrl ?? null);
  const [active, setActive] = useState(existing?.active ?? true);
  const [upload, setUpload] = useState<Upload>({ state: "idle" });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const cents = parseMoneyToCents(price);
  const priceError = price.trim() !== "" && cents === null ? "Use un monto válido, p. ej. 2,50 (máximo 2 decimales)." : undefined;
  const busy = pending || upload.state === "uploading";

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_BYTES) return setUpload({ state: "error", message: "La imagen pesa más de 6 MB." });
    setUpload({ state: "uploading" });
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("name", name || "producto");
      const res = await fetch("/panel/catalogo/upload", { method: "POST", body });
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
    if (cents === null) {
      setError("Escriba un precio válido.");
      return;
    }
    setError(null);
    start(async () => {
      const payload = { name, description, categoryId, priceCents: cents, imageUrl, active };
      const r = existing ? await updateProductAction(existing.id, payload) : await createProductAction(payload);
      if (r.ok) onDone(r.message);
      else setError(r.message);
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <Field label="Nombre" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required autoComplete="off" />
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${uid}-cat`} className="text-sm font-semibold">
          Categoría
        </label>
        <select id={`${uid}-cat`} className={select} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${uid}-desc`} className="text-sm font-semibold">
          Descripción <span className="font-normal text-muted">(opcional)</span>
        </label>
        <textarea
          id={`${uid}-desc`}
          rows={3}
          maxLength={300}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="w-full rounded-md border border-line-strong bg-surface p-3 text-base text-ink focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus"
        />
      </div>
      <Field
        label="Precio (USD)"
        inputMode="decimal"
        placeholder="0,00"
        value={price}
        onChange={(e) => setPrice(e.target.value)}
        disabled={!canPrice}
        error={priceError}
        hint={cents !== null ? <>Se mostrará como <strong>{formatCents(cents)}</strong></> : "Ejemplo: 2,50"}
        required
        autoComplete="off"
      />

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-semibold">Imagen</legend>
        <div className="flex items-center gap-3">
          <div className="relative size-24 shrink-0 overflow-hidden rounded-md bg-surface-2">
            {imageUrl ? (
              <Image src={imageUrl} alt="Vista previa de la imagen del producto" fill sizes="96px" unoptimized className="object-cover" />
            ) : (
              <span className="flex size-full items-center justify-center p-2 text-center text-xs text-muted">Sin imagen</span>
            )}
          </div>
          <div className="flex flex-col items-start gap-2">
            <input
              ref={fileRef}
              id={`${uid}-file`}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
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
        Activo (visible en el punto de venta y el sitio)
      </label>

      {!existing ? (
        <p className="rounded-md bg-surface-2 p-3 text-sm text-ink" role="note">
          {NEW_PRODUCT_RECIPE_NOTE}
        </p>
      ) : (
        showNoRecipeNotice(existing) && (
          <p className="rounded-md border border-warning bg-warning-bg p-3 text-sm font-semibold text-warning" role="note">
            ⚠ {NO_RECIPE_NOTICE}
          </p>
        )
      )}

      {error && (
        <p role="alert" className="rounded-md bg-error-bg p-3 text-base font-semibold text-error">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose} disabled={pending}>
          Cancelar
        </Button>
        <Button type="submit" loading={pending} disabled={busy || cents === null || name.trim().length < 2}>
          {existing ? "Guardar cambios" : "Crear producto"}
        </Button>
      </div>
    </form>
  );
}
