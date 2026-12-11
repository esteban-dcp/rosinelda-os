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
      /** Descuento total (promociones + manual). */
      discountCents: number;
      promoDiscountCents: number;
      manualDiscountCents: number;
      manualDiscountReason: string | null;
      taxCents: number;
      totalCents: number;
      changeCents: number;
      /** true si el servidor ya tenía esta venta (reintento con la misma clave): no se duplicó. */
      replayed: boolean;
    }
  | { ok: false; kind: "rechazado" | "pendiente"; reason: string; attemptId: string }
  | { ok: false; kind: "sin_stock"; message: string; shortages: CheckoutShortage[] }
  | { ok: false; kind: "validacion"; code: string; message: string }
  | { ok: false; kind: "no_autorizado"; message: string; status?: 401 | 403 }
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
