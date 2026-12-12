import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BrandMark } from "@/components/brand/brand-mark";
import { formatCents } from "@/components/ui/format";
import { CheckIcon, CloseIcon, ReceiptIcon } from "@/components/ui/icons";
import { db } from "@/lib/db/client";
import { getPublicVerification } from "@/lib/services/verify";
import { formatDateTime, PAYMENT_LABEL } from "../../panel/facturas/list-params";

export const metadata: Metadata = {
  title: "Verificar comprobante · La Rosinelda",
  robots: { index: false, follow: false },
};

/**
 * Página PÚBLICA (sin sesión) que abre el QR del ticket. Solo muestra número, fecha, total, forma de pago y
 * estado; si la firma es inválida o la factura no existe responde 404 igual en ambos casos. El token se
 * valida dentro del servicio, antes de leer la BD. Cache-Control: no-store lo pone proxy.ts.
 */
export default async function Page({ params }: PageProps<"/verificar/[token]">) {
  const { token } = await params;
  const v = await getPublicVerification({ db }, token);
  if (!v) notFound();
  const valid = v.status === "emitida";

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center gap-5 px-4 py-8">
      <Link href="/" aria-label="La Rosinelda, inicio" className="press grid size-24 place-items-center rounded-full bg-plate p-1.5 shadow-lift ring-4 ring-brand-3">
        <BrandMark size={84} alt="" className="h-full w-auto" />
      </Link>

      <div className="text-center">
        <p className="font-display text-xl font-bold">La Rosinelda</p>
        <h1 className="mt-1 inline-flex items-center gap-2 text-base font-semibold text-muted">
          <ReceiptIcon width={20} height={20} aria-hidden />
          Comprobante de demostración
        </h1>
      </div>

      <section
        aria-label="Estado del comprobante"
        data-testid="verify-status"
        data-status={valid ? "valida" : "anulada"}
        className={`flex w-full flex-col items-center gap-2 rounded-lg border-2 px-4 py-6 text-center ${
          valid ? "border-success bg-success-bg text-success" : "border-error bg-error-bg text-error"
        }`}
      >
        <span aria-hidden className="grid size-16 place-items-center rounded-full bg-current/15">
          {valid ? <CheckIcon width={40} height={40} /> : <CloseIcon width={40} height={40} />}
        </span>
        <p className="font-display text-5xl font-extrabold tracking-wide">{valid ? "VÁLIDA" : "ANULADA"}</p>
        {!valid && v.voidedAt !== null && <p className="text-base font-semibold">Anulada el {formatDateTime(v.voidedAt)}</p>}
      </section>

      <dl className="grid w-full grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-lg border border-line bg-surface p-5 text-base shadow-1">
        <dt className="text-muted">Factura n.º</dt>
        <dd className="text-right font-mono font-bold">{v.numberLabel}</dd>
        <dt className="text-muted">Fecha y hora</dt>
        <dd className="text-right">{formatDateTime(v.createdAt)}</dd>
        <dt className="text-muted">Total</dt>
        <dd className="text-right text-lg font-bold tabular-nums">{formatCents(v.totalCents)}</dd>
        <dt className="text-muted">Forma de pago</dt>
        <dd className="text-right">{v.paymentMethods.length ? v.paymentMethods.map((m) => PAYMENT_LABEL[m]).join(" + ") : "—"}</dd>
      </dl>

      {v.loyalty && (
        <section aria-label="Programa de puntos" data-testid="verify-loyalty" className="w-full rounded-lg border border-line bg-surface-2 p-4 text-center">
          <p className="text-base font-semibold">
            Programa de puntos: {v.loyalty.cycle} de {v.loyalty.every} compras
          </p>
          {v.loyalty.rewardAvailable && <p className="mt-1 text-base font-bold text-primary-text">Tiene un helado gratis disponible</p>}
        </section>
      )}

      <p className="text-center text-sm text-muted">
        Comprobante de demostración, sin validez tributaria. Sin conexión con el SRI. Esta página no muestra datos personales.
      </p>
    </main>
  );
}
