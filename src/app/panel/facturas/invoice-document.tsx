import { BrandMark } from "@/components/brand/brand-mark";
import { formatCents } from "@/components/ui/format";
import { formatBps } from "@/lib/domain/discount";
import type { getInvoiceDetail, getIssuerInfo } from "@/lib/services/invoices";
import { formatDateTime, PAYMENT_LABEL } from "./list-params";
import { qrSvgPath } from "./invoice-qr";
import { StatusBadge } from "./status-badge";

type Detail = NonNullable<Awaited<ReturnType<typeof getInvoiceDetail>>>;
type Issuer = Awaited<ReturnType<typeof getIssuerInfo>>;

const DOC_LABEL = { cedula: "Cédula", ruc: "RUC", pasaporte: "Pasaporte" } as const;

// Impresión: se oculta todo salvo el comprobante. A4 por defecto; "Imprimir ticket 80 mm"
// (print-button.tsx) marca <html data-print="ticket"> y añade su @page antes de window.print().
const PRINT_CSS = `
@page { size: A4; margin: 15mm; }
@media print {
  body * { visibility: hidden !important; }
  .invoice-doc, .invoice-doc * { visibility: visible !important; }
  .invoice-doc { position: absolute; left: 0; top: 0; width: 100%; max-width: 180mm !important; margin: 0 !important;
    padding: 0 !important; border: 0 !important; box-shadow: none !important; background: #fff !important; color: #000 !important;
    font-size: 11pt; line-height: 1.4; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .invoice-doc * { box-shadow: none !important; color: #000 !important; background: transparent !important; }
  .invoice-doc .inv-stamp { border-color: #000 !important; }
  .invoice-doc .inv-qr svg { width: 32mm; height: 32mm; }
  html[data-print="ticket"] .invoice-doc { width: 74mm; max-width: none !important; font-size: 11px; line-height: 1.35; }
  html[data-print="ticket"] .invoice-doc table { font-size: 10.5px; }
  html[data-print="ticket"] .invoice-doc .inv-title { font-size: 14px; }
  html[data-print="ticket"] .invoice-doc .inv-qr svg { width: 30mm; height: 30mm; }
}`;

export function InvoiceDocument({
  d,
  issuer,
  voidedByName,
  verifyUrl,
}: {
  d: Detail;
  issuer: Issuer;
  voidedByName: string | null;
  /** URL pública de verificación que codifica el QR (ver invoice-qr.ts). */
  verifyUrl: string;
}) {
  const { invoice, customer, cashier, items, payments, totals } = d;
  const voided = invoice.status === "anulada";
  const paid = payments.filter((p) => p.status === "aprobado");
  const qr = qrSvgPath(verifyUrl);

  return (
    <article
      aria-label={`Factura ${invoice.numberLabel}`}
      className="invoice-doc relative mx-auto w-full max-w-xl overflow-hidden rounded-lg border border-line bg-surface p-5 text-base shadow-1 sm:p-8"
    >
      <style>{PRINT_CSS}</style>

      {voided && (
        <div
          aria-hidden
          className="inv-stamp pointer-events-none absolute right-4 top-24 -rotate-12 rounded-md border-4 border-error px-4 py-1 font-display text-3xl font-extrabold tracking-widest text-error opacity-80"
        >
          ANULADA
        </div>
      )}

      <header className="border-b border-dashed border-line-strong pb-3 text-center">
        <span className="mx-auto mb-2 grid size-20 place-items-center rounded-full bg-plate p-1">
          <BrandMark size={72} alt="" className="h-full w-auto" />
        </span>
        <p className="inv-title font-display text-xl font-bold">{issuer.legalName}</p>
        {issuer.ruc && <p>RUC: {issuer.ruc}</p>}
        {issuer.address && <p>{issuer.address}</p>}
        {issuer.phone && <p>Tel. {issuer.phone}</p>}
        <p className="mt-2 font-bold">FACTURA</p>
        <p className="font-mono text-lg font-bold">N.º {invoice.numberLabel}</p>
        <p className="mt-1"><StatusBadge status={invoice.status} /></p>
      </header>

      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 border-b border-dashed border-line-strong py-3">
        <dt className="text-muted">Fecha</dt>
        <dd>{formatDateTime(invoice.createdAt)}</dd>
        <dt className="text-muted">Cliente</dt>
        <dd>{customer.name}</dd>
        <dt className="text-muted">{DOC_LABEL[customer.docType]}</dt>
        <dd>{customer.docNumber}</dd>
        <dt className="text-muted">Cajero</dt>
        <dd>{cashier.name}</dd>
      </dl>

      <table className="w-full border-collapse py-3 text-left">
        <caption className="sr-only">Detalle de la factura</caption>
        <thead>
          <tr className="border-b border-line-strong text-sm">
            <th scope="col" className="py-1.5 pr-1 font-semibold">Cant.</th>
            <th scope="col" className="py-1.5 pr-1 font-semibold">Descripción</th>
            <th scope="col" className="py-1.5 pr-1 text-right font-semibold">P. unit.</th>
            <th scope="col" className="py-1.5 pr-1 text-right font-semibold">Desc.</th>
            <th scope="col" className="py-1.5 text-right font-semibold">Total</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it) => (
            <tr key={it.id} className="border-b border-line align-top">
              <td className="py-1.5 pr-1 tabular-nums">{it.qty}</td>
              <td className="py-1.5 pr-1">
                {it.name}
                {totals.loyaltyProductId === it.productId && <span className="block text-xs text-muted">1 gratis · premio de fidelidad</span>}
              </td>
              <td className="py-1.5 pr-1 text-right tabular-nums">{formatCents(it.unitPriceCents)}</td>
              <td className="py-1.5 pr-1 text-right tabular-nums">{it.discountCents ? `-${formatCents(it.discountCents)}` : "—"}</td>
              <td className="py-1.5 text-right font-semibold tabular-nums">{formatCents(it.lineTotalCents)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 text-right">
        <dt>Subtotal</dt>
        <dd className="tabular-nums">{formatCents(totals.subtotalCents)}</dd>
        {totals.manualDiscountCents > 0 || totals.loyaltyDiscountCents > 0 ? (
          <>
            <dt>Promociones</dt>
            <dd className="tabular-nums">{totals.promoDiscountCents ? `-${formatCents(totals.promoDiscountCents)}` : formatCents(0)}</dd>
            {totals.loyaltyDiscountCents > 0 && (
              <>
                <dt>Premio de fidelidad (helado gratis)</dt>
                <dd className="tabular-nums">-{formatCents(totals.loyaltyDiscountCents)}</dd>
              </>
            )}
            {totals.manualDiscountCents > 0 && (
              <>
                <dt>
                  Descuento manual
                  {totals.manualDiscountBps !== null ? ` ${formatBps(totals.manualDiscountBps)}` : ""} ({totals.manualDiscountReason})
                </dt>
                <dd className="tabular-nums">-{formatCents(totals.manualDiscountCents)}</dd>
              </>
            )}
          </>
        ) : (
          <>
            <dt>Descuentos</dt>
            <dd className="tabular-nums">{totals.discountCents ? `-${formatCents(totals.discountCents)}` : formatCents(0)}</dd>
          </>
        )}
        <dt>Base imponible</dt>
        <dd className="tabular-nums">{formatCents(totals.baseCents)}</dd>
        <dt>IVA {totals.ivaBps / 100} %</dt>
        <dd className="tabular-nums">{formatCents(totals.taxCents)}</dd>
        <dt className="border-t border-line-strong pt-1 text-lg font-bold">TOTAL</dt>
        <dd className="border-t border-line-strong pt-1 text-lg font-bold tabular-nums">{formatCents(totals.totalCents)}</dd>
      </dl>

      <section className="mt-4 border-t border-dashed border-line-strong pt-3">
        <h2 className="font-display text-base font-bold">Forma de pago</h2>
        {paid.length === 0 ? (
          <p>—</p>
        ) : (
          <ul>
            {paid.map((p) => (
              <li key={p.id}>
                {PAYMENT_LABEL[p.method]}
                {p.method === "tarjeta" && p.reference ? ` ····${p.reference.slice(-4)}` : ""}
                {p.method === "transferencia" && p.reference ? ` · Ref. ${p.reference}` : ""}
                {` · ${formatCents(p.amountCents)}`}
                {p.method === "efectivo" && p.cashReceivedCents != null && (
                  <span className="block text-sm text-muted">
                    Recibido {formatCents(p.cashReceivedCents)} · Vuelto {formatCents(p.changeCents ?? 0)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {voided && (
        <section className="mt-4 rounded-md border border-error bg-error-bg p-3 text-error" aria-label="Anulación">
          <h2 className="font-display text-base font-bold">Factura anulada</h2>
          <p><strong>Motivo:</strong> {invoice.voidReason}</p>
          <p>
            <strong>Fecha:</strong> {invoice.voidedAt ? formatDateTime(invoice.voidedAt) : "—"}
            {voidedByName ? <> · <strong>Por:</strong> {voidedByName}</> : null}
          </p>
          <p>Stock devuelto al inventario.</p>
        </section>
      )}

      <figure className="inv-qr mt-5 flex flex-col items-center gap-1.5 border-t border-dashed border-line-strong pt-4">
        {/* QR en servidor (SVG sin JS). Margen blanco de 4 módulos: zona silenciosa del estándar. */}
        <svg
          viewBox={`-4 -4 ${qr.size + 8} ${qr.size + 8}`}
          role="img"
          aria-label={`Código QR de demostración de la factura ${invoice.numberLabel}`}
          data-verify-url={verifyUrl}
          className="size-32 rounded-sm bg-plate text-cocoa"
          shapeRendering="crispEdges"
        >
          <path d={qr.d} fill="currentColor" />
        </svg>
        <figcaption className="text-xs font-semibold text-muted">QR de demostración · escanéalo para verificar · sin validez tributaria</figcaption>
      </figure>

      <footer className="mt-4 border-t border-dashed border-line-strong pt-3 text-center text-sm font-semibold">
        Comprobante de demostración, sin validez tributaria.
        <span className="block font-normal text-muted">Sin conexión con el SRI. RUC y cédulas ficticios.</span>
      </footer>
    </article>
  );
}
