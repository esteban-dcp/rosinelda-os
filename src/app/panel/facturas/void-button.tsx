"use client";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { voidInvoiceAction } from "./actions";

const MIN = 5;
const MAX = 300;

export function VoidButton({ invoiceId, numberLabel }: { invoiceId: string; numberLabel: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const fid = useId();
  const short = reason.trim().length < MIN;

  function close() {
    if (pending) return;
    setOpen(false);
    setError(null);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (short) {
      setError(`El motivo debe tener al menos ${MIN} caracteres.`);
      return;
    }
    setError(null);
    start(async () => {
      try {
        const r = await voidInvoiceAction({ invoiceId, reason });
        if (!r.ok) {
          setError(r.message);
          if (r.status === 409 || r.status === 403 || r.status === 401) router.refresh();
          return;
        }
        setOpen(false);
        setReason("");
        router.refresh();
      } catch {
        setError("No se pudo anular la factura. Revisa tu conexión e inténtalo de nuevo.");
      }
    });
  }

  return (
    <>
      <Button variant="danger" onClick={() => setOpen(true)}>
        Anular factura
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title={`Anular factura ${numberLabel}`}
        description="Esta acción es irreversible: la factura queda anulada y se devuelve el stock de los insumos vendidos."
      >
        <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${fid}-reason`} className="text-sm font-semibold">
              Motivo de la anulación (obligatorio)
            </label>
            <textarea
              id={`${fid}-reason`}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={MAX}
              rows={3}
              required
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${fid}-err` : undefined}
              className="w-full rounded-md border border-line-strong bg-surface p-3 text-base text-ink focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus aria-[invalid=true]:border-error"
            />
            <span className="text-sm text-muted">Mínimo {MIN} caracteres. {reason.length}/{MAX}</span>
          </div>
          {error && (
            <p id={`${fid}-err`} role="alert" className="rounded-md bg-error-bg p-3 font-semibold text-error">
              {error}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={close} disabled={pending}>
              Cancelar
            </Button>
            <Button type="submit" variant="danger" loading={pending} disabled={short}>
              Anular y devolver stock
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
