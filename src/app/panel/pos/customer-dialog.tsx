"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { lookupCustomer, saveCustomer } from "./actions";
import type { CustomerResult, CustomerView } from "./types";

type Mode = "buscar" | "nuevo";

/** Elegir cliente: Consumidor final (por defecto), buscar por cédula/RUC o crear uno nuevo. */
export function CustomerDialog({
  open,
  onClose,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  /** null = Consumidor final. */
  onSelect: (c: CustomerView | null) => void;
}) {
  return (
    <Dialog open={open} onClose={onClose} title="Cliente" description="Por defecto la venta se factura a Consumidor final.">
      {open && <Body onClose={onClose} onSelect={onSelect} />}
    </Dialog>
  );
}

function Body({ onClose, onSelect }: { onClose: () => void; onSelect: (c: CustomerView | null) => void }) {
  const [mode, setMode] = useState<Mode>("buscar");
  const [doc, setDoc] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<CustomerView | null | undefined>(undefined);

  const digits = (v: string) => v.replace(/\D/g, "").slice(0, 13);

  async function run(fn: () => Promise<CustomerResult>, after: (r: Extract<CustomerResult, { ok: true }>) => void) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await fn();
      if (r.ok) after(r);
      else setError(r.message);
    } catch {
      setError("No se pudo conectar. Revise la conexión e intente de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Button
        variant="secondary"
        onClick={() => {
          onSelect(null);
          onClose();
        }}
      >
        Usar Consumidor final
      </Button>

      <div role="group" aria-label="Modo" className="grid grid-cols-2 gap-2">
        {(["buscar", "nuevo"] as const).map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={mode === m}
            onClick={() => {
              setMode(m);
              setError(null);
              setFound(undefined);
            }}
            className="min-h-11 rounded-md border border-line-strong px-3 font-semibold text-ink hover:bg-surface-2 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-on-primary"
          >
            {m === "buscar" ? "Buscar cliente" : "Crear cliente"}
          </button>
        ))}
      </div>

      {mode === "buscar" ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => lookupCustomer(doc), (r) => setFound(r.customer));
          }}
        >
          <Field
            label="Cédula (10 dígitos) o RUC (13)"
            inputMode="numeric"
            autoComplete="off"
            value={doc}
            onChange={(e) => {
              setDoc(digits(e.target.value));
              setFound(undefined);
            }}
          />
          <Button type="submit" loading={busy} disabled={doc.length === 0}>
            Buscar
          </Button>
          <div aria-live="polite">
            {found === null && (
              <p className="text-muted">
                No hay un cliente con ese documento.{" "}
                <button type="button" className="font-semibold text-primary-text underline" onClick={() => setMode("nuevo")}>
                  Crear uno nuevo
                </button>
              </p>
            )}
            {found && (
              <div className="flex items-center justify-between gap-2 rounded-md bg-surface-2 p-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{found.name}</p>
                  <p className="text-sm text-muted">{found.docNumber}</p>
                </div>
                <Button
                  onClick={() => {
                    onSelect(found);
                    onClose();
                  }}
                >
                  Usar
                </Button>
              </div>
            )}
          </div>
        </form>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => saveCustomer({ docNumber: doc, name, email: email || undefined }), (r) => {
              onSelect(r.customer);
              onClose();
            });
          }}
        >
          <Field label="Nombre" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} required />
          <Field
            label="Cédula o RUC"
            inputMode="numeric"
            autoComplete="off"
            value={doc}
            onChange={(e) => setDoc(digits(e.target.value))}
            hint="Datos de demostración: solo se valida la longitud (10 o 13 dígitos)."
            required
          />
          <Field label="Correo (opcional)" type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Button type="submit" loading={busy} disabled={name.trim().length < 2 || doc.length === 0}>
            Guardar y usar
          </Button>
        </form>
      )}

      {error && (
        <p role="alert" className="rounded-md bg-error-bg p-3 font-semibold text-error">
          {error}
        </p>
      )}
    </div>
  );
}
