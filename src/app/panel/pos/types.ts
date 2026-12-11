/** Contratos serializables entre la server action `checkout` y la UI del punto de venta. */

export type PaymentMethod = "efectivo" | "tarjeta" | "transferencia";

export type CheckoutShortage = {
  supplyName: string;
  unit: string;
  needed: number;
  available: number;
  products: string[];
};

export type CheckoutResult =
  | {
      ok: true;
      saleId: string;
      invoiceId: string;
      invoiceLabel: string;
      method: PaymentMethod;
      subtotalCents: number;
      discountCents: number;
      taxCents: number;
      totalCents: number;
      changeCents: number;
    }
  | { ok: false; kind: "rechazado" | "pendiente"; reason: string; attemptId: string }
  | { ok: false; kind: "sin_stock"; message: string; shortages: CheckoutShortage[] }
  | { ok: false; kind: "validacion"; code: string; message: string }
  | { ok: false; kind: "no_autorizado"; message: string }
  | { ok: false; kind: "error"; message: string };

export type CustomerView = {
  id: string;
  name: string;
  docType: "cedula" | "ruc" | "pasaporte";
  docNumber: string;
  email: string | null;
};

export type CustomerResult =
  | { ok: true; customer: CustomerView | null }
  | { ok: false; message: string };
