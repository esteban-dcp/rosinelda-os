/**
 * Programa de puntos "cada N compras, un helado gratis" (reglas en domain/loyalty.ts).
 *
 * El contador se DERIVA por consulta (nunca se guarda): compras = ventas `completada` del cliente;
 * canjes activos = `loyalty_redemptions` cuya venta sigue `completada`. Así anular una venta (la que
 * canjeó o una compra anterior) ajusta el contador sin tocar nada más.
 *
 * `createSale` usa `assertRedemptionAllowed` (comprobación temprana, antes del cobro) y
 * `reserveRedemption` (INSERT condicional dentro de la misma transacción: la fila solo entra si el
 * premio sigue disponible; 0 filas afectadas = se aborta TODO con PREMIO_NO_DISPONIBLE).
 */
import { and, count, eq, inArray, ne, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { categories, customers, loyaltyRedemptions, sales, settings } from "@/lib/db/schema";
import { DomainError } from "@/lib/domain/errors";
import {
  isConsumidorFinal,
  isLoyaltyEligibleKind,
  loyaltyProgress,
  parseLoyaltyConfig,
  type LoyaltyConfig,
  type LoyaltyProgress,
} from "@/lib/domain/loyalty";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Q = Db | Tx;

export const LOYALTY_SETTING_KEYS = ["loyalty_enabled", "loyalty_every", "loyalty_reward_cap_cents"] as const;

export type LoyaltyStatus = LoyaltyProgress & {
  /** Programa activado en Ajustes. Desactivado: el contador existe pero no se muestra ni se canjea. */
  enabled: boolean;
  /** false para Consumidor final (no acumula ni canjea). */
  accrues: boolean;
  capCents: number;
};

export async function loadLoyaltyConfig(q: Q, strict = false): Promise<LoyaltyConfig> {
  const rows = await q.select().from(settings).where(inArray(settings.key, [...LOYALTY_SETTING_KEYS]));
  return parseLoyaltyConfig(new Map(rows.map((r) => [r.key, r.value])), strict);
}

/** Ventas completadas del cliente (opcionalmente sin contar una venta, p. ej. la que se está creando). */
export async function countPurchases(q: Q, customerId: string, excludeSaleId?: string): Promise<number> {
  const [r] = await q
    .select({ n: count() })
    .from(sales)
    .where(
      and(
        eq(sales.customerId, customerId),
        eq(sales.status, "completada"),
        excludeSaleId ? ne(sales.id, excludeSaleId) : undefined,
      ),
    );
  return r?.n ?? 0;
}

/** Canjes cuya venta sigue completada (las anuladas liberan su premio). */
export async function countActiveRedemptions(q: Q, customerId: string): Promise<number> {
  const [r] = await q
    .select({ n: count() })
    .from(loyaltyRedemptions)
    .innerJoin(sales, eq(sales.id, loyaltyRedemptions.saleId))
    .where(and(eq(loyaltyRedemptions.customerId, customerId), eq(sales.status, "completada")));
  return r?.n ?? 0;
}

/** Estado de fidelidad de un cliente. Consumidor final: sin acumulación (todo en 0, `accrues: false`). */
export async function getLoyaltyStatus(deps: { db: Db }, customerId: string): Promise<LoyaltyStatus> {
  const { db } = deps;
  const [customer] = await db.select().from(customers).where(eq(customers.id, customerId));
  if (!customer) throw new DomainError("CLIENTE_INVALIDO", "El cliente indicado no existe.");
  const cfg = await loadLoyaltyConfig(db);
  if (isConsumidorFinal(customer)) {
    return { ...loyaltyProgress(0, 0, cfg.every), enabled: cfg.enabled, accrues: false, capCents: cfg.capCents };
  }
  // Lecturas en serie (no Promise.all): con el cliente libSQL local, dos lecturas simultáneas justo después de
  // una transacción abren conexiones en carrera y pueden dejar una con datos viejos (visto en las pruebas).
  const purchases = await countPurchases(db, customerId);
  const redeemed = await countActiveRedemptions(db, customerId);
  return { ...loyaltyProgress(purchases, redeemed, cfg.every), enabled: cfg.enabled, accrues: true, capCents: cfg.capCents };
}

/**
 * Comprobación temprana (dentro de la transacción de venta, antes del cobro): programa activo, cliente
 * identificado, producto elegible y premio disponible. No reserva nada; la reserva es `reserveRedemption`.
 */
export async function assertRedemptionAllowed(
  tx: Tx,
  args: { customerId: string; categoryId: string; productName: string; cfg: LoyaltyConfig },
): Promise<void> {
  const { customerId, categoryId, productName, cfg } = args;
  if (!cfg.enabled) {
    throw new DomainError("PREMIO_DESACTIVADO", "El programa de puntos está desactivado.");
  }
  const [customer] = await tx.select().from(customers).where(eq(customers.id, customerId));
  if (!customer || isConsumidorFinal(customer)) {
    throw new DomainError("PREMIO_CLIENTE_INVALIDO", "Identifique al cliente: el Consumidor final no acumula ni canjea puntos.");
  }
  const [cat] = await tx.select({ kind: categories.kind }).from(categories).where(eq(categories.id, categoryId));
  if (!isLoyaltyEligibleKind(cat?.kind)) {
    throw new DomainError("PREMIO_PRODUCTO_NO_ELEGIBLE", `"${productName}" no es elegible para el helado gratis (solo copas, conos y sabores).`);
  }
  const purchases = await countPurchases(tx, customerId);
  const redeemed = await countActiveRedemptions(tx, customerId);
  if (loyaltyProgress(purchases, redeemed, cfg.every).available < 1) {
    throw new DomainError("PREMIO_NO_DISPONIBLE", "El cliente no tiene un helado gratis disponible.");
  }
}

/**
 * Reserva el premio con un INSERT condicional atómico: la fila entra solo si, con la venta ya insertada
 * (que NO cuenta como compra de este canje) y los canjes activos actuales, quedan >= 1 premios.
 * Devuelve false si no entró (carrera perdida o premio ya usado): quien llama debe abortar la venta.
 */
export async function reserveRedemption(
  tx: Tx,
  args: { customerId: string; saleId: string; productId: string; discountCents: number; every: number; nowMs: number },
): Promise<boolean> {
  const { customerId, saleId, productId, discountCents, every, nowMs } = args;
  if (!Number.isSafeInteger(every) || every < 2 || !Number.isSafeInteger(discountCents) || discountCents < 0) {
    throw new DomainError("CONFIG_INVALIDA", "Datos inválidos para reservar el premio de fidelidad.");
  }
  const id = crypto.randomUUID();
  const res = await tx.run(sql`
    INSERT INTO loyalty_redemptions (id, customer_id, sale_id, product_id, discount_cents, created_at)
    SELECT ${id}, ${customerId}, ${saleId}, ${productId}, ${discountCents}, ${nowMs}
    WHERE (
      (SELECT count(*) FROM sales WHERE customer_id = ${customerId} AND status = 'completada' AND id <> ${saleId}) / CAST(${every} AS INTEGER)
      - (SELECT count(*) FROM loyalty_redemptions r JOIN sales s ON s.id = r.sale_id
           WHERE r.customer_id = ${customerId} AND s.status = 'completada')
    ) >= 1`);
  return res.rowsAffected === 1;
}
