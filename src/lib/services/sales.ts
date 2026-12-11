/**
 * Servicio de ventas: createSale y voidInvoice.
 *
 * Reglas del concurso que se garantizan aquí:
 * - La venta, sus ítems, el pago aprobado, el descuento de insumos, los
 *   movimientos de stock y la factura se guardan en UNA transacción: o todo o nada.
 * - Sin stock suficiente no se vende (el UPDATE condicional + CHECK >= 0 lo impiden).
 * - Un pago no aprobado no crea venta: solo deja su intento (sale_id NULL).
 * - El nombre y el precio salen SIEMPRE de la BD (el cliente solo manda ids y cantidades).
 * - Anular devuelve el stock con movimientos 'anulacion' y nunca borra filas.
 * - Descuento manual del pedido: se RECALCULA aquí (nunca se confía en totales del cliente), después
 *   de las promociones y con tope para el cajero (`discount_max_bps`, validado con el rol de la BD);
 *   se prorratea en sale_items.discount_cents y se guarda en sales (manual_discount_*).
 * - Premio de fidelidad ("cada N compras, un helado gratis"): el cliente solo manda el producto de la línea;
 *   el servidor recalcula elegibilidad, valor y tope, comprueba el cliente (nunca Consumidor final) y reserva
 *   el canje con un INSERT condicional DENTRO de la transacción (0 filas = PREMIO_NO_DISPONIBLE y rollback total).
 *   Orden: promociones por línea, premio (descuento de línea), descuento manual sobre lo que queda, IVA una vez.
 * - Idempotencia: con `idempotencyKey`, reintentar un cobro ya registrado devuelve la
 *   MISMA venta/factura (`replayed: true`) sin escribir nada; un rechazo o un faltante de
 *   stock no crean venta y por tanto no consumen la clave.
 *
 * Concurrencia: las transacciones de escritura de libSQL usan BEGIN IMMEDIATE,
 * por lo que se serializan; toda la lectura (productos, precios, stock, ajustes)
 * ocurre DENTRO de la transacción para no decidir con datos obsoletos.
 */
import { createHash } from "node:crypto";
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import {
  customers,
  invoices,
  loyaltyRedemptions,
  paymentAttempts,
  products,
  promotions,
  recipeItems,
  saleItems,
  sales,
  settings,
  stockMovements,
  supplies,
  users,
} from "@/lib/db/schema";
import { can } from "@/lib/auth/permissions";
import {
  assertWithinCashierCap,
  DEFAULT_DISCOUNT_MAX_BPS,
  normalizeDiscountReason,
  type ManualDiscountInput,
} from "@/lib/domain/discount";
import { DomainError } from "@/lib/domain/errors";
import { formatInvoiceNumber } from "@/lib/domain/invoice-number";
import {
  canCloseSale,
  confirmTransfer,
  DEFAULT_REJECT_LAST4,
  payCard,
  payCash,
  payTransfer,
} from "@/lib/domain/payments";
import type { LoyaltyConfig } from "@/lib/domain/loyalty";
import { computeTotals, type LoyaltyRewardInput, type Promotion, type Totals } from "@/lib/domain/totals";
import { assertRedemptionAllowed, loadLoyaltyConfig, reserveRedemption } from "@/lib/services/loyalty";

export type Deps = { db: Db; now?: () => number };

export type PaymentInput =
  | { method: "efectivo"; receivedCents: number }
  | { method: "tarjeta"; last4: string }
  | { method: "transferencia"; reference: string; confirmed: boolean };

export type CreateSaleInput = {
  cashierId: string;
  customerId?: string;
  lines: { productId: string; qty: number }[];
  payment: PaymentInput;
  /** Descuento manual del pedido (% en puntos básicos o monto en centavos) con motivo obligatorio. */
  manualDiscount?: ManualDiscountInput;
  /** Canje del premio de fidelidad: producto de la línea cuya unidad se regala (el valor lo calcula el servidor). */
  loyaltyRedemption?: { productId: string };
  /** UUID (o 16-64 caracteres alfanuméricos/guiones) generado por el POS por intento de cobro. */
  idempotencyKey?: string;
};

export type Sale = typeof sales.$inferSelect;
export type SaleItem = typeof saleItems.$inferSelect;
export type Invoice = typeof invoices.$inferSelect;

export type CreateSaleResult =
  | {
      ok: true;
      sale: Sale;
      items: SaleItem[];
      invoice: Invoice;
      totals: Totals;
      changeCents: number;
      /** true si la venta ya existía para esa clave de idempotencia (no se escribió nada). */
      replayed?: boolean;
    }
  | {
      ok: false;
      reason: string;
      attemptId: string;
      status: "rechazado" | "pendiente";
    };

export type StockShortage = {
  supplyId: string;
  supplyName: string;
  unit: string;
  needed: number;
  available: number;
  products: string[];
};

/** Faltante de insumos; `shortages` lista todos los insumos y productos afectados. */
export class StockInsuficienteError extends DomainError {
  readonly shortages: StockShortage[];

  constructor(shortages: StockShortage[]) {
    const detail = shortages
      .map(
        (s) =>
          `${s.supplyName} (necesita ${s.needed} ${s.unit}, hay ${s.available} ${s.unit}; afecta a: ${s.products.join(", ")})`,
      )
      .join("; ");
    super("STOCK_INSUFICIENTE", `Stock insuficiente: ${detail}.`);
    this.name = "StockInsuficienteError";
    this.shortages = shortages;
  }
}

export const MAX_QTY_PER_LINE = 99;
export const MAX_LINES = 50;

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const MIN_REASON_LENGTH = 5;
const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9-]{16,64}$/; // incluye los UUID

// ───────────── helpers ─────────────

function isBusy(e: unknown): boolean {
  const err = e as { code?: string; message?: string; cause?: unknown } | null;
  if (!err) return false;
  const text = `${err.code ?? ""} ${err.message ?? ""}`;
  return /SQLITE_BUSY|database is locked/i.test(text) || isBusy(err.cause);
}

/** Reintenta SOLO si no se llegó a empezar la transacción (BUSY/locked): es seguro, todo se revirtió. */
async function writeTx<T>(db: Db, fn: (tx: Tx) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.transaction(fn);
    } catch (e) {
      if (attempt >= 40 || !isBusy(e)) throw e;
      await new Promise((r) => setTimeout(r, 10 + Math.floor(Math.random() * 40)));
    }
  }
}

async function loadSettings(tx: Tx): Promise<Map<string, string>> {
  const rows = await tx.select().from(settings);
  return new Map(rows.map((r) => [r.key, r.value]));
}

function requiredIntSetting(map: Map<string, string>, key: string, min: number): number {
  const raw = map.get(key);
  const n = raw === undefined ? NaN : Number(raw);
  if (!Number.isSafeInteger(n) || n < min) {
    throw new DomainError("CONFIG_INVALIDA", `Falta o es inválido el ajuste "${key}".`);
  }
  return n;
}

function validateLines(input: CreateSaleInput["lines"]): { productId: string; qty: number }[] {
  if (!Array.isArray(input) || input.length === 0) {
    throw new DomainError("CARRITO_VACIO", "El carrito está vacío.");
  }
  if (input.length > MAX_LINES) {
    throw new DomainError("CARRITO_INVALIDO", `El carrito admite como máximo ${MAX_LINES} líneas.`);
  }
  // Una misma línea repetida se funde en una sola (suma de cantidades).
  const merged = new Map<string, number>();
  for (const l of input) {
    if (!l || typeof l.productId !== "string" || l.productId === "") {
      throw new DomainError("PRODUCTO_INVALIDO", "Línea con producto inválido.");
    }
    if (!Number.isSafeInteger(l.qty) || l.qty < 1) {
      throw new DomainError("CANTIDAD_INVALIDA", "La cantidad debe ser un entero mayor o igual a 1.");
    }
    merged.set(l.productId, (merged.get(l.productId) ?? 0) + l.qty);
  }
  for (const qty of merged.values()) {
    if (qty > MAX_QTY_PER_LINE) {
      throw new DomainError(
        "CANTIDAD_INVALIDA",
        `La cantidad máxima por producto es ${MAX_QTY_PER_LINE}.`,
      );
    }
  }
  return [...merged].map(([productId, qty]) => ({ productId, qty }));
}

function validatePaymentShape(p: PaymentInput): void {
  const ok =
    p &&
    ((p.method === "efectivo" && typeof p.receivedCents === "number") ||
      (p.method === "tarjeta" && typeof p.last4 === "string") ||
      (p.method === "transferencia" &&
        typeof p.reference === "string" &&
        typeof p.confirmed === "boolean"));
  if (!ok) throw new DomainError("PAGO_INVALIDO", "Datos de pago inválidos.");
}

function validateManualDiscountShape(d: unknown): ManualDiscountInput | undefined {
  if (d === undefined || d === null) return undefined;
  const x = d as Partial<{ kind: string; bps: unknown; cents: unknown; reason: unknown }>;
  if (typeof d !== "object" || (x.kind !== "percent" && x.kind !== "amount")) {
    throw new DomainError("DESCUENTO_INVALIDO", "Descuento inválido.");
  }
  // Los límites y el motivo se validan en el dominio (resolveManualDiscount) con el monto real.
  const reason = normalizeDiscountReason(x.reason);
  if (x.kind === "percent") return { kind: "percent", bps: x.bps as number, reason };
  return { kind: "amount", cents: x.cents as number, reason };
}

function validateLoyaltyShape(d: unknown): { productId: string } | undefined {
  if (d === undefined || d === null) return undefined;
  const x = d as Partial<{ productId: unknown }>;
  if (typeof d !== "object" || typeof x.productId !== "string" || x.productId === "") {
    throw new DomainError("PREMIO_INVALIDO", "Canje de fidelidad inválido.");
  }
  return { productId: x.productId };
}

/** Tope del cajero en bps: ajuste `discount_max_bps` (por defecto 1000 = 10 %). */
function cashierDiscountCap(map: Map<string, string>): number {
  const raw = map.get("discount_max_bps");
  if (raw === undefined) return DEFAULT_DISCOUNT_MAX_BPS;
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n < 0 || n > 10000) {
    throw new DomainError("CONFIG_INVALIDA", 'Falta o es inválido el ajuste "discount_max_bps".');
  }
  return n;
}

function validateIdempotencyKey(key: unknown): string | undefined {
  if (key === undefined) return undefined;
  if (typeof key !== "string" || !IDEMPOTENCY_KEY_RE.test(key)) {
    throw new DomainError(
      "CLAVE_IDEMPOTENCIA_INVALIDA",
      "La clave de idempotencia debe tener entre 16 y 64 caracteres alfanuméricos o guiones.",
    );
  }
  return key;
}

/** Huella determinista del carrito (productId+qty, ya fundido y ordenado) y del método de pago. */
function requestFingerprint(lines: { productId: string; qty: number }[], method: string): string {
  const canon = [...lines]
    .sort((a, b) => (a.productId < b.productId ? -1 : a.productId > b.productId ? 1 : 0))
    .map((l) => [l.productId, l.qty]);
  return createHash("sha256").update(JSON.stringify([canon, method])).digest("hex");
}

/**
 * Si ya hay una venta con esa clave, devuelve su resultado original (reconstruido de lo guardado)
 * o lanza CLAVE_IDEMPOTENCIA_EN_USO si la solicitud difiere (cajero, cliente, carrito o método).
 * No escribe nada. Devuelve null si la clave aún no existe.
 */
async function loadReplay(
  tx: Tx,
  key: string,
  input: CreateSaleInput,
  lines: { productId: string; qty: number }[],
): Promise<Extract<CreateSaleResult, { ok: true }> | null> {
  const [sale] = await tx.select().from(sales).where(eq(sales.idempotencyKey, key));
  if (!sale) return null;

  const inUse = () =>
    new DomainError(
      "CLAVE_IDEMPOTENCIA_EN_USO",
      "La clave de idempotencia ya se usó con otro cajero, cliente, carrito o método de pago.",
    );

  const items = await tx.select().from(saleItems).where(eq(saleItems.saleId, sale.id));
  const [redemption] = await tx.select().from(loyaltyRedemptions).where(eq(loyaltyRedemptions.saleId, sale.id));
  const [approved] = await tx
    .select()
    .from(paymentAttempts)
    .where(and(eq(paymentAttempts.saleId, sale.id), eq(paymentAttempts.status, "aprobado")));
  const [invoice] = await tx.select().from(invoices).where(eq(invoices.saleId, sale.id));
  if (!approved || !invoice) {
    throw new DomainError("VENTA_INCONSISTENTE", "La venta asociada a la clave está incompleta.");
  }

  // Cliente: si no se indicó, la venta original debió ser a "Consumidor final".
  let expectedCustomerId = input.customerId;
  if (expectedCustomerId === undefined) {
    const [cf] = await tx
      .select({ id: customers.id })
      .from(customers)
      .where(and(eq(customers.docType, "ruc"), eq(customers.docNumber, "9999999999999")));
    expectedCustomerId = cf?.id;
  }
  const md = validateManualDiscountShape(input.manualDiscount);
  const sameDiscount = md
    ? sale.manualDiscountReason === md.reason &&
      (md.kind === "percent"
        ? sale.manualDiscountBps === md.bps
        : sale.manualDiscountBps === null && sale.manualDiscountCents === md.cents)
    : sale.manualDiscountCents === 0;
  const sameLoyalty = (redemption?.productId ?? null) === (validateLoyaltyShape(input.loyaltyRedemption)?.productId ?? null);
  if (
    !sameDiscount ||
    !sameLoyalty ||
    sale.cashierId !== input.cashierId ||
    sale.customerId !== expectedCustomerId ||
    approved.method !== input.payment.method ||
    requestFingerprint(items, approved.method) !== requestFingerprint(lines, input.payment.method)
  ) {
    throw inUse();
  }

  const cats = await tx
    .select({ id: products.id, categoryId: products.categoryId })
    .from(products)
    .where(inArray(products.id, items.map((i) => i.productId)));
  const categoryOf = new Map(cats.map((c) => [c.id, c.categoryId]));
  const totals: Totals = {
    lines: items.map((i) => ({
      productId: i.productId,
      categoryId: categoryOf.get(i.productId) ?? "",
      name: i.name,
      unitPriceCents: i.unitPriceCents,
      qty: i.qty,
      lineSubtotalCents: i.unitPriceCents * i.qty,
      discountCents: i.discountCents,
      // Por línea no se guarda el reparto promo/manual: se muestra todo como descuento de la línea
      // (salvo el premio de fidelidad, que sí consta en loyalty_redemptions).
      promoDiscountCents: i.discountCents - (redemption && redemption.productId === i.productId ? redemption.discountCents : 0),
      loyaltyDiscountCents: redemption && redemption.productId === i.productId ? redemption.discountCents : 0,
      manualDiscountCents: 0,
      lineTotalCents: i.lineTotalCents,
      promotionId: i.promotionId,
    })),
    subtotalCents: sale.subtotalCents,
    discountCents: sale.discountCents,
    promoDiscountCents: sale.discountCents - sale.manualDiscountCents - (redemption?.discountCents ?? 0),
    loyaltyDiscountCents: redemption?.discountCents ?? 0,
    loyaltyProductId: redemption?.productId ?? null,
    manualDiscountCents: sale.manualDiscountCents,
    manualDiscountBps: sale.manualDiscountBps,
    manualDiscountReason: sale.manualDiscountReason,
    baseCents: sale.subtotalCents - sale.discountCents,
    taxCents: sale.taxCents,
    totalCents: sale.totalCents,
  };
  return {
    ok: true,
    sale,
    items,
    invoice,
    totals,
    changeCents: approved.changeCents ?? 0,
    replayed: true,
  };
}

function isIdempotencyConflict(e: unknown): boolean {
  const err = e as { message?: string; cause?: unknown } | null;
  if (!err) return false;
  return (
    /UNIQUE constraint failed:.*idempotency_key|sales_idempotency_key_uq/i.test(err.message ?? "") ||
    isIdempotencyConflict(err.cause)
  );
}

// ───────────── createSale ─────────────

type Outcome =
  | { kind: "done"; result: CreateSaleResult }
  | { kind: "cash_insufficient"; error: DomainError };

export async function createSale(deps: Deps, input: CreateSaleInput): Promise<CreateSaleResult> {
  const { db } = deps;
  const now = deps.now ?? Date.now;

  // Validación estructural previa (no toca la BD).
  if (!input || typeof input.cashierId !== "string" || input.cashierId === "") {
    throw new DomainError("CAJERO_INVALIDO", "Cajero inválido.");
  }
  const lines = validateLines(input.lines);
  validatePaymentShape(input.payment);
  const idemKey = validateIdempotencyKey(input.idempotencyKey);
  const manual = validateManualDiscountShape(input.manualDiscount);
  const loyaltyReq = validateLoyaltyShape(input.loyaltyRedemption);

  // Comprobación + insert van en la MISMA transacción de escritura (serializada). El índice UNIQUE
  // es la red de seguridad: si aun así dos escrituras chocan, se relee y se devuelve la existente.
  let outcome: Outcome;
  try {
    outcome = await writeTx(db, (tx) => runSale(tx, input, lines, manual, loyaltyReq, idemKey, now));
  } catch (e) {
    if (!idemKey || !isIdempotencyConflict(e)) throw e;
    const replay = await writeTx(db, (tx) => loadReplay(tx, idemKey, input, lines));
    if (!replay) throw e;
    return replay;
  }

  if (outcome.kind === "cash_insufficient") throw outcome.error;
  return outcome.result;
}

async function runSale(
  tx: Tx,
  input: CreateSaleInput,
  lines: { productId: string; qty: number }[],
  manual: ManualDiscountInput | undefined,
  loyaltyReq: { productId: string } | undefined,
  idemKey: string | undefined,
  now: () => number,
): Promise<Outcome> {
  if (idemKey) {
    const replay = await loadReplay(tx, idemKey, input, lines);
    if (replay) return { kind: "done", result: replay };
  }
  const nowMs = now();

  const [cashier] = await tx.select().from(users).where(eq(users.id, input.cashierId));
  if (!cashier || !cashier.active) {
    throw new DomainError("CAJERO_INVALIDO", "Cajero inexistente o inactivo.");
  }
  if (manual && !can(cashier.role, "sale:discount")) {
    throw new DomainError("DESCUENTO_NO_AUTORIZADO", "No tiene permiso para aplicar descuentos.");
  }

  let customerId = input.customerId;
  if (customerId === undefined) {
    const [cf] = await tx
      .select()
      .from(customers)
      .where(and(eq(customers.docType, "ruc"), eq(customers.docNumber, "9999999999999")));
    if (!cf) throw new DomainError("CLIENTE_INVALIDO", 'No existe el cliente "Consumidor final".');
    customerId = cf.id;
  } else {
    const [c] = await tx.select().from(customers).where(eq(customers.id, customerId));
    if (!c) throw new DomainError("CLIENTE_INVALIDO", "El cliente indicado no existe.");
  }

  // Productos: precio, nombre y categoría SIEMPRE de la BD; solo activos.
  const productIds = lines.map((l) => l.productId);
  const productRows = await tx.select().from(products).where(inArray(products.id, productIds));
  const productById = new Map(productRows.map((p) => [p.id, p]));
  for (const l of lines) {
    const p = productById.get(l.productId);
    if (!p) throw new DomainError("PRODUCTO_NO_DISPONIBLE", "Un producto del carrito no existe.");
    if (!p.active) {
      throw new DomainError("PRODUCTO_NO_DISPONIBLE", `El producto "${p.name}" no está disponible.`);
    }
  }

  const promoRows = await tx.select().from(promotions).where(eq(promotions.active, true));
  const promos: Promotion[] = promoRows.map((p) => ({
    id: p.id,
    name: p.name,
    kind: p.kind,
    value: p.value,
    scope: p.scope,
    productId: p.productId ?? undefined,
    categoryId: p.categoryId ?? undefined,
    startsAt: p.startsAt,
    endsAt: p.endsAt,
    active: p.active,
  }));

  const cfg = await loadSettings(tx);
  const ivaBps = requiredIntSetting(cfg, "iva_bps", 0);

  // Premio de fidelidad: el servidor decide si procede (cliente, línea, elegibilidad, disponibilidad y tope).
  let loyalty: LoyaltyRewardInput | null = null;
  let loyaltyCfg: LoyaltyConfig | null = null;
  if (loyaltyReq) {
    loyaltyCfg = await loadLoyaltyConfig(tx, true);
    const p = productById.get(loyaltyReq.productId); // solo están los productos del carrito
    if (!p) throw new DomainError("PREMIO_LINEA_INVALIDA", "La línea elegida para el premio no está en el pedido.");
    await assertRedemptionAllowed(tx, { customerId, categoryId: p.categoryId, productName: p.name, cfg: loyaltyCfg });
    loyalty = { productId: p.id, capCents: loyaltyCfg.capCents };
  }

  const totals = computeTotals(
    lines.map((l) => {
      const p = productById.get(l.productId)!;
      return {
        productId: p.id,
        categoryId: p.categoryId,
        name: p.name,
        unitPriceCents: p.priceCents,
        qty: l.qty,
      };
    }),
    promos,
    ivaBps,
    nowMs,
    manual,
    loyalty,
  );
  // Tope del cajero sobre la base que recibe el descuento manual (tras promociones y premio); el administrador llega hasta el 100 %.
  if (manual && cashier.role !== "admin") {
    assertWithinCashierCap(
      manual,
      totals.subtotalCents - totals.promoDiscountCents - totals.loyaltyDiscountCents,
      cashierDiscountCap(cfg),
    );
  }

  // ── Decisión del pago ──
  const pay = input.payment;
  let status: "aprobado" | "rechazado" | "pendiente";
  let reason: string | null = null;
  let reference: string | null = null;
  let cashReceived: number | null = null;
  let changeCents = 0;

  if (pay.method === "efectivo") {
    cashReceived = pay.receivedCents;
    try {
      const r = payCash(totals.totalCents, pay.receivedCents);
      status = r.status;
      changeCents = r.changeCents;
    } catch (e) {
      if (e instanceof DomainError && e.code === "EFECTIVO_INSUFICIENTE") {
        await tx.insert(paymentAttempts).values({
          cashierId: input.cashierId,
          method: "efectivo",
          status: "rechazado",
          amountCents: totals.totalCents,
          cashReceivedCents: pay.receivedCents,
          reason: e.message,
          createdAt: nowMs,
        });
        // Se confirma el intento rechazado y se lanza el error DESPUÉS del commit.
        return { kind: "cash_insufficient", error: e };
      }
      throw e;
    }
  } else if (pay.method === "tarjeta") {
    const rejectList = cfg.has("card_reject_last4")
      ? cfg
          .get("card_reject_last4")!
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : DEFAULT_REJECT_LAST4;
    const r = payCard(totals.totalCents, pay.last4, rejectList);
    status = r.status;
    reason = r.reason ?? null;
    reference = pay.last4;
  } else {
    const pending = payTransfer(totals.totalCents, pay.reference);
    reference = pending.reference;
    if (pay.confirmed) {
      status = confirmTransfer(pending.reference).status;
    } else {
      status = pending.status;
      reason = "Transferencia pendiente de confirmación";
    }
  }

  if (!canCloseSale(status)) {
    // Pago no aprobado: solo se guarda el intento; sin venta, stock ni factura.
    const [attempt] = await tx
      .insert(paymentAttempts)
      .values({
        cashierId: input.cashierId,
        method: pay.method,
        status,
        amountCents: totals.totalCents,
        reference,
        reason,
        createdAt: nowMs,
      })
      .returning({ id: paymentAttempts.id });
    return {
      kind: "done",
      result: {
        ok: false,
        reason: reason ?? "Pago no aprobado",
        attemptId: attempt.id,
        status: status === "pendiente" ? "pendiente" : "rechazado",
      },
    };
  }

  // ── (a) Necesidades de insumos: receta × cantidad, agregadas por insumo ──
  const recipes = await tx.select().from(recipeItems).where(inArray(recipeItems.productId, productIds));
  const needs = new Map<string, { needed: number; products: Set<string> }>();
  for (const l of lines) {
    const productName = productById.get(l.productId)!.name;
    for (const r of recipes) {
      if (r.productId !== l.productId) continue;
      const e = needs.get(r.supplyId) ?? { needed: 0, products: new Set<string>() };
      e.needed += r.qty * l.qty;
      e.products.add(productName);
      needs.set(r.supplyId, e);
    }
  }

  // Pre-verificación: reporta TODOS los faltantes de una vez.
  const supplyIds = [...needs.keys()];
  const supplyRows = supplyIds.length
    ? await tx.select().from(supplies).where(inArray(supplies.id, supplyIds))
    : [];
  const shortages: StockShortage[] = [];
  for (const s of supplyRows) {
    const n = needs.get(s.id)!;
    if (s.stockQty < n.needed) {
      shortages.push({
        supplyId: s.id,
        supplyName: s.name,
        unit: s.unit,
        needed: n.needed,
        available: s.stockQty,
        products: [...n.products],
      });
    }
  }
  if (shortages.length > 0) throw new StockInsuficienteError(shortages);

  // ── (b) Descuento atómico y condicional; 0 filas => aborta TODO ──
  for (const s of supplyRows) {
    const n = needs.get(s.id)!;
    const updated = await tx
      .update(supplies)
      .set({ stockQty: sql`${supplies.stockQty} - ${n.needed}` })
      .where(and(eq(supplies.id, s.id), gte(supplies.stockQty, n.needed)))
      .returning({ id: supplies.id });
    if (updated.length === 0) {
      throw new StockInsuficienteError([
        {
          supplyId: s.id,
          supplyName: s.name,
          unit: s.unit,
          needed: n.needed,
          available: s.stockQty,
          products: [...n.products],
        },
      ]);
    }
  }

  // ── (c) Venta, ítems, pago aprobado, movimientos ──
  const [sale] = await tx
    .insert(sales)
    .values({
      cashierId: input.cashierId,
      customerId,
      status: "completada",
      subtotalCents: totals.subtotalCents,
      discountCents: totals.discountCents,
      taxCents: totals.taxCents,
      totalCents: totals.totalCents,
      ivaBps,
      idempotencyKey: idemKey ?? null,
      manualDiscountCents: totals.manualDiscountCents,
      manualDiscountBps: totals.manualDiscountBps,
      manualDiscountReason: totals.manualDiscountReason,
      manualDiscountBy: manual ? input.cashierId : null,
      // Entra al tablero de cocina; las ventas previas a la migración 0003 quedan 'entregada'.
      fulfillmentStatus: "en_preparacion",
      createdAt: nowMs,
    })
    .returning();

  // Reserva atómica del premio (venta ya insertada, que no cuenta como compra de este canje).
  // 0 filas = otro cobro se llevó el premio: se aborta TODO (stock, venta, pago) por rollback.
  if (loyalty && loyaltyCfg) {
    const reserved = await reserveRedemption(tx, {
      customerId,
      saleId: sale.id,
      productId: loyalty.productId,
      discountCents: totals.loyaltyDiscountCents,
      every: loyaltyCfg.every,
      nowMs,
    });
    if (!reserved) throw new DomainError("PREMIO_NO_DISPONIBLE", "El cliente no tiene un helado gratis disponible.");
  }

  const items = await tx
    .insert(saleItems)
    .values(
      totals.lines.map((l) => ({
        saleId: sale.id,
        productId: l.productId,
        name: l.name,
        unitPriceCents: l.unitPriceCents,
        qty: l.qty,
        discountCents: l.discountCents,
        lineTotalCents: l.lineTotalCents,
        promotionId: l.promotionId,
        createdAt: nowMs,
      })),
    )
    .returning();

  await tx.insert(paymentAttempts).values({
    saleId: sale.id,
    cashierId: input.cashierId,
    method: pay.method,
    status: "aprobado",
    amountCents: totals.totalCents,
    cashReceivedCents: cashReceived,
    changeCents: pay.method === "efectivo" ? changeCents : null,
    reference,
    createdAt: nowMs,
  });

  if (supplyRows.length > 0) {
    await tx.insert(stockMovements).values(
      supplyRows.map((s) => ({
        supplyId: s.id,
        type: "venta" as const,
        qty: -needs.get(s.id)!.needed,
        refType: "sale",
        refId: sale.id,
        userId: input.cashierId,
        note: "Venta",
        createdAt: nowMs,
      })),
    );
  }

  // ── (d) Secuencial atómico (misma transacción) y factura ──
  // Si algo falla antes del commit el contador se revierte con todo lo demás:
  // NO hay huecos en la numeración por ventas fallidas.
  const seqRes = await tx.run(
    sql`INSERT INTO counters (name, value) VALUES ('invoice', 1)
        ON CONFLICT(name) DO UPDATE SET value = value + 1 RETURNING value`,
  );
  const seq = Number(seqRes.rows[0]?.value);
  if (!Number.isSafeInteger(seq)) {
    throw new DomainError("CONTADOR_INVALIDO", "No se pudo obtener el secuencial de factura.");
  }
  const label = formatInvoiceNumber(
    requiredIntSetting(cfg, "invoice_establishment", 1),
    requiredIntSetting(cfg, "invoice_point", 1),
    seq,
  );
  const [invoice] = await tx
    .insert(invoices)
    .values({
      saleId: sale.id,
      number: seq,
      numberLabel: label,
      customerId,
      status: "emitida",
      createdAt: nowMs,
    })
    .returning();

  return { kind: "done", result: { ok: true, sale, items, invoice, totals, changeCents } };
}

// ───────────── voidInvoice ─────────────

export type VoidInvoiceResult = {
  invoice: Invoice;
  sale: Sale;
  restored: { supplyId: string; qty: number }[];
};

export async function voidInvoice(
  deps: Deps,
  input: { invoiceId: string; reason: string; userId: string },
): Promise<VoidInvoiceResult> {
  const now = deps.now ?? Date.now;
  const reason = typeof input?.reason === "string" ? input.reason.trim() : "";
  if (reason.length < MIN_REASON_LENGTH) {
    throw new DomainError(
      "MOTIVO_REQUERIDO",
      `El motivo de anulación es obligatorio (mínimo ${MIN_REASON_LENGTH} caracteres).`,
    );
  }
  if (typeof input.invoiceId !== "string" || input.invoiceId === "") {
    throw new DomainError("FACTURA_NO_ENCONTRADA", "La factura no existe.");
  }

  return writeTx(deps.db, async (tx) => {
    const nowMs = now();

    const [user] = await tx.select().from(users).where(eq(users.id, input.userId));
    if (!user || !user.active) {
      throw new DomainError("USUARIO_INVALIDO", "Usuario inexistente o inactivo.");
    }

    // Transición atómica: solo una llamada puede pasar de 'emitida' a 'anulada'.
    const [invoice] = await tx
      .update(invoices)
      .set({ status: "anulada", voidReason: reason, voidedAt: nowMs, voidedBy: input.userId })
      .where(and(eq(invoices.id, input.invoiceId), eq(invoices.status, "emitida")))
      .returning();
    if (!invoice) {
      const [exists] = await tx.select({ id: invoices.id }).from(invoices).where(eq(invoices.id, input.invoiceId));
      if (!exists) throw new DomainError("FACTURA_NO_ENCONTRADA", "La factura no existe.");
      throw new DomainError("FACTURA_YA_ANULADA", "La factura ya está anulada.");
    }

    const [sale] = await tx
      .update(sales)
      .set({ status: "anulada" })
      .where(eq(sales.id, invoice.saleId))
      .returning();

    const movements = await tx
      .select()
      .from(stockMovements)
      .where(
        and(
          eq(stockMovements.refType, "sale"),
          eq(stockMovements.refId, invoice.saleId),
          eq(stockMovements.type, "venta"),
        ),
      );

    const restored: { supplyId: string; qty: number }[] = [];
    for (const m of movements) {
      const qty = -m.qty; // la venta es negativa: la anulación repone lo mismo en positivo
      await tx.insert(stockMovements).values({
        supplyId: m.supplyId,
        type: "anulacion",
        qty,
        refType: "sale",
        refId: invoice.saleId,
        userId: input.userId,
        note: `Anulación factura ${invoice.numberLabel}: ${reason}`,
        createdAt: nowMs,
      });
      await tx
        .update(supplies)
        .set({ stockQty: sql`${supplies.stockQty} + ${qty}` })
        .where(eq(supplies.id, m.supplyId));
      restored.push({ supplyId: m.supplyId, qty });
    }

    return { invoice, sale, restored };
  });
}
