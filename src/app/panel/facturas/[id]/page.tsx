import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth/guards";
import { can } from "@/lib/auth/permissions";
import { db } from "@/lib/db/client";
import { getInvoiceDetail, getIssuerInfo, getUserName } from "@/lib/services/invoices";
import { InvoiceDocument } from "../invoice-document";
import { PrintButton } from "../print-button";
import { VoidButton } from "../void-button";

export const metadata: Metadata = { title: "Factura · La Rosinelda" };

export default async function Page({ params }: PageProps<"/panel/facturas/[id]">) {
  const user = await requirePermission("invoice:view");
  const { id } = await params;
  const d = await getInvoiceDetail({ db }, id);
  if (!d) notFound();
  const [issuer, voidedByName] = await Promise.all([
    getIssuerInfo({ db }),
    getUserName({ db }, d.invoice.voidedBy),
  ]);
  const canVoid = can(user.role, "invoice:void") && d.invoice.status === "emitida";

  return (
    <>
      <div className="mx-auto mb-4 flex max-w-xl flex-wrap items-center justify-between gap-3">
        <Link href="/panel/facturas" className="inline-flex min-h-11 items-center font-semibold text-primary-text underline">
          ← Facturas
        </Link>
        <div className="flex flex-wrap gap-2">
          <PrintButton />
          {canVoid && <VoidButton invoiceId={d.invoice.id} numberLabel={d.invoice.numberLabel} />}
        </div>
      </div>
      <InvoiceDocument d={d} issuer={issuer} voidedByName={voidedByName} />
    </>
  );
}
