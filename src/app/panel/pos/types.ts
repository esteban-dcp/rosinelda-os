/** Contratos serializables entre la server action `checkout` y la UI del punto de venta. */

export type PaymentMethod = "efectivo" | "tarjeta" | "transferencia";

export type CheckoutShortage = {
  supplyName: string;
  unit: string;
  needed: number;
  available: number;
  products: string[];
};

/** Resumen para el mensaje de caja: "Suma 1 compra: ahora X de N" o "¡Ganó un helado gratis!". */
export type LoyaltyAfterSale = {
  purchases: number;
  every: number;
  /** Posición dentro del ciclo (compras mod N). */
  cycle: number;
  available: number;
  /** Esta venta completó un ciclo: ganó un helado gratis para la próxima compra. */
  earnedNow: boolean;
  /** Esta venta canjeó un premio. */
  redeemedNow: boolean;
};

/** Estado de fidelidad que muestra la tarjeta del POS al elegir cliente. */
export type LoyaltyView = {
  enabled: boolean;
  accrues: boolean;
  purchases: number;
  every: number;
  cycle: number;
  earned: number;
  redeemed: number;
  available: number;
  toNext: number;
  capCents: number;
};

export type LoyaltyResult = { ok: true; status: LoyaltyView } | { ok: false; message: string };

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
      /** Premio de fidelidad (helado gratis) incluido en el descuento total; 0 sin canje. */
      loyaltyDiscountCents: number;
      manualDiscountCents: number;
      manualDiscountReason: string | null;
      taxCents: number;
      totalCents: number;
      changeCents: number;
      /** true si el servidor ya tenía esta venta (reintento con la misma clave): no se duplicó. */
      replayed: boolean;
      /** Estado de fidelidad del cliente tras la venta; null si es Consumidor final o el programa está desactivado. */
      loyalty: LoyaltyAfterSale | null;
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
