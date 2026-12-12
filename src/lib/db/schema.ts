import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

/**
 * Reglas transversales:
 * - Dinero: SIEMPRE centavos en INTEGER (nunca floats).
 * - Cantidades de insumos: SIEMPRE enteras en la unidad base (g, ml o u).
 * - Fechas: epoch en milisegundos (INTEGER).
 * - IDs: TEXT (UUID), salvo `counters` y `settings` que usan clave natural.
 */

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

// epoch ms generado por la propia BD (también funciona con inserts SQL crudos)
const createdAt = () =>
  integer("created_at")
    .notNull()
    .default(sql`(cast(unixepoch('subsec') * 1000 as integer))`);

// ───────────── Usuarios ─────────────
export const users = sqliteTable("users", {
  id: id(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: text("role", { enum: ["admin", "cajero"] }).notNull(),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdAt: createdAt(),
});

// ───────────── Catálogo ─────────────
export const categories = sqliteTable("categories", {
  id: id(),
  name: text("name").notNull().unique(),
  kind: text("kind", {
    enum: ["sabor", "cono", "copa", "topping", "bebida", "otro"],
  }).notNull(),
  sort: integer("sort").notNull().default(0),
  createdAt: createdAt(),
});

export const products = sqliteTable(
  "products",
  {
    id: id(),
    categoryId: text("category_id")
      .notNull()
      .references(() => categories.id),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    priceCents: integer("price_cents").notNull(),
    imageUrl: text("image_url"),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    sort: integer("sort").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    check("products_price_nonneg", sql`${t.priceCents} >= 0`),
    index("products_category_idx").on(t.categoryId),
  ],
);

export const promotions = sqliteTable(
  "promotions",
  {
    id: id(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    // 'percent': value = porcentaje entero 1-100. 'fixed': value = centavos a descontar.
    kind: text("kind", { enum: ["percent", "fixed"] }).notNull(),
    value: integer("value").notNull(),
    scope: text("scope", { enum: ["product", "category", "all"] }).notNull(),
    productId: text("product_id").references(() => products.id),
    categoryId: text("category_id").references(() => categories.id),
    startsAt: integer("starts_at"),
    endsAt: integer("ends_at"),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    showOnSite: integer("show_on_site", { mode: "boolean" })
      .notNull()
      .default(false),
    imageUrl: text("image_url"),
    createdAt: createdAt(),
  },
  (t) => [
    check("promotions_value_positive", sql`${t.value} > 0`),
    check(
      "promotions_percent_range",
      sql`${t.kind} <> 'percent' OR ${t.value} <= 100`,
    ),
  ],
);

// ───────────── Inventario ─────────────
export const supplies = sqliteTable(
  "supplies",
  {
    id: id(),
    name: text("name").notNull().unique(),
    unit: text("unit", { enum: ["g", "ml", "u"] }).notNull(),
    // Existencias en unidad base. Nunca negativas: no existe "deuda de stock".
    stockQty: integer("stock_qty").notNull().default(0),
    // Umbral de alerta de stock bajo (unidad base).
    minQty: integer("min_qty").notNull().default(0),
    // Costo por UNIDAD BASE en milésimas de centavo (entero, sin floats).
    // Ej.: 1 g que cuesta 0,5 centavos => 500 (1 kg = 500 centavos = USD 5,00).
    costPerUnitMilliCents: integer("cost_per_unit_milli_cents")
      .notNull()
      .default(0),
    createdAt: createdAt(),
  },
  (t) => [
    check("supplies_stock_nonneg", sql`${t.stockQty} >= 0`),
    check("supplies_min_nonneg", sql`${t.minQty} >= 0`),
    check("supplies_cost_nonneg", sql`${t.costPerUnitMilliCents} >= 0`),
  ],
);

export const recipeItems = sqliteTable(
  "recipe_items",
  {
    productId: text("product_id")
      .notNull()
      .references(() => products.id),
    supplyId: text("supply_id")
      .notNull()
      .references(() => supplies.id),
    qty: integer("qty").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.productId, t.supplyId] }),
    check("recipe_qty_positive", sql`${t.qty} > 0`),
    // Búsqueda inversa (¿qué recetas usan este insumo?): la PK solo cubre productId primero.
    index("recipe_items_supply_idx").on(t.supplyId),
  ],
);

export const stockMovements = sqliteTable(
  "stock_movements",
  {
    id: id(),
    supplyId: text("supply_id")
      .notNull()
      .references(() => supplies.id),
    type: text("type", {
      enum: ["ingreso", "venta", "anulacion", "ajuste"],
    }).notNull(),
    // Con signo: ingreso/anulacion positivos, venta negativo, ajuste ±.
    qty: integer("qty").notNull(),
    refType: text("ref_type"),
    refId: text("ref_id"),
    userId: text("user_id").references(() => users.id),
    note: text("note").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [
    index("stock_movements_supply_idx").on(t.supplyId),
    index("stock_movements_ref_idx").on(t.refType, t.refId),
    // Historial (orden por fecha, filtro por rango) y consumo de los últimos días para reponer.
    index("stock_movements_created_at_idx").on(t.createdAt),
  ],
);

// ───────────── Clientes ─────────────
export const customers = sqliteTable(
  "customers",
  {
    id: id(),
    docType: text("doc_type", { enum: ["cedula", "ruc", "pasaporte"] }).notNull(),
    docNumber: text("doc_number").notNull(),
    name: text("name").notNull(),
    email: text("email"),
    phone: text("phone"),
    createdAt: createdAt(),
  },
  // Un documento = un cliente: evita duplicados por altas simultáneas (puntos y compras se repartirían).
  (t) => [uniqueIndex("customers_doc_number_uq").on(t.docNumber)],
);

// ───────────── Ventas ─────────────
export const sales = sqliteTable(
  "sales",
  {
    id: id(),
    cashierId: text("cashier_id")
      .notNull()
      .references(() => users.id),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id),
    status: text("status", { enum: ["completada", "anulada"] })
      .notNull()
      .default("completada"),
    subtotalCents: integer("subtotal_cents").notNull(),
    discountCents: integer("discount_cents").notNull().default(0),
    taxCents: integer("tax_cents").notNull(),
    totalCents: integer("total_cents").notNull(),
    // Snapshot de la tasa de IVA vigente al vender (puntos básicos: 1500 = 15 %).
    ivaBps: integer("iva_bps").notNull(),
    // Clave de idempotencia del cobro (UUID del POS). NULL = venta sin clave; en SQLite los
    // NULL no chocan en un índice UNIQUE, así que solo las claves reales se vuelven únicas.
    idempotencyKey: text("idempotency_key"),
    // Descuento manual del pedido. `discount_cents` ya lo incluye (promociones + manual);
    // `manual_discount_cents` es solo la parte manual (0 = sin descuento manual).
    // Los CHECK (cents >= 0; bps entre 0 y 10000) viven en la migración 0002 como CHECK de columna
    // (ADD COLUMN aditivo, sin reconstruir la tabla); drizzle no los modela a nivel de columna.
    manualDiscountCents: integer("manual_discount_cents").notNull().default(0),
    // Puntos básicos pedidos (1000 = 10 %); NULL si fue monto fijo o no hay descuento manual.
    manualDiscountBps: integer("manual_discount_bps"),
    manualDiscountReason: text("manual_discount_reason"),
    manualDiscountBy: text("manual_discount_by").references(() => users.id),
    // Pantalla de cocina: en_preparacion -> lista -> entregada (solo hacia adelante). Las ventas
    // anteriores a la migración 0003 quedan 'entregada'; las nuevas nacen 'en_preparacion'.
    // El CHECK (IN los tres estados) vive en la migración 0003 como CHECK de columna.
    fulfillmentStatus: text("fulfillment_status", { enum: ["en_preparacion", "lista", "entregada"] })
      .notNull()
      .default("entregada"),
    // Epoch ms del último cambio de estado de cocina; NULL si nunca cambió.
    fulfillmentUpdatedAt: integer("fulfillment_updated_at"),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      "sales_amounts_nonneg",
      sql`${t.subtotalCents} >= 0 AND ${t.discountCents} >= 0 AND ${t.taxCents} >= 0 AND ${t.totalCents} >= 0`,
    ),
    index("sales_created_at_idx").on(t.createdAt),
    index("sales_fulfillment_idx").on(t.fulfillmentStatus, t.createdAt),
    uniqueIndex("sales_idempotency_key_uq").on(t.idempotencyKey),
    // Compras completadas de un cliente (programa de puntos, en cada cobro y en el POS).
    index("sales_customer_status_idx").on(t.customerId, t.status),
  ],
);

export const saleItems = sqliteTable(
  "sale_items",
  {
    id: id(),
    saleId: text("sale_id")
      .notNull()
      .references(() => sales.id),
    productId: text("product_id")
      .notNull()
      .references(() => products.id),
    // Snapshot: nombre y precio al momento de la venta.
    name: text("name").notNull(),
    unitPriceCents: integer("unit_price_cents").notNull(),
    qty: integer("qty").notNull(),
    discountCents: integer("discount_cents").notNull().default(0),
    lineTotalCents: integer("line_total_cents").notNull(),
    promotionId: text("promotion_id").references(() => promotions.id),
    createdAt: createdAt(),
  },
  (t) => [
    check("sale_items_qty_positive", sql`${t.qty} > 0`),
    index("sale_items_sale_idx").on(t.saleId),
  ],
);

export const paymentAttempts = sqliteTable(
  "payment_attempts",
  {
    id: id(),
    // NULL cuando el intento fue rechazado y la venta no llegó a crearse.
    saleId: text("sale_id").references(() => sales.id),
    cashierId: text("cashier_id")
      .notNull()
      .references(() => users.id),
    method: text("method", {
      enum: ["efectivo", "tarjeta", "transferencia"],
    }).notNull(),
    status: text("status", {
      enum: ["aprobado", "rechazado", "pendiente"],
    }).notNull(),
    amountCents: integer("amount_cents").notNull(),
    cashReceivedCents: integer("cash_received_cents"),
    changeCents: integer("change_cents"),
    // Últimos 4 dígitos de la tarjeta o nº de referencia de la transferencia.
    reference: text("reference"),
    reason: text("reason"),
    createdAt: createdAt(),
  },
  (t) => [index("payment_attempts_sale_idx").on(t.saleId)],
);

export const invoices = sqliteTable(
  "invoices",
  {
    id: id(),
    saleId: text("sale_id")
      .notNull()
      .unique()
      .references(() => sales.id),
    // Secuencial único, tomado de counters('invoice').
    number: integer("number").notNull().unique(),
    // Formato 001-001-000000123 (establecimiento-punto-secuencial).
    numberLabel: text("number_label").notNull().unique(),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id),
    status: text("status", { enum: ["emitida", "anulada"] })
      .notNull()
      .default("emitida"),
    voidReason: text("void_reason"),
    voidedAt: integer("voided_at"),
    voidedBy: text("voided_by").references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    // Filtro por rango de fechas del listado de facturas.
    index("invoices_created_at_idx").on(t.createdAt),
  ],
);

// ───────────── Fidelidad ─────────────
// Canje del premio "cada N compras, un helado gratis". El contador de compras NO se guarda: se deriva
// de `sales` (completadas del cliente). Un canje está activo mientras su venta siga completada.
export const loyaltyRedemptions = sqliteTable(
  "loyalty_redemptions",
  {
    id: id(),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id),
    // Una venta canjea como máximo un premio.
    saleId: text("sale_id")
      .notNull()
      .unique()
      .references(() => sales.id),
    // Producto de la línea cuya unidad se regaló.
    productId: text("product_id")
      .notNull()
      .references(() => products.id),
    // Valor del premio = min(neto unitario tras promoción, tope). Incluido en sale_items/sales.discount_cents.
    discountCents: integer("discount_cents").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check("loyalty_redemptions_discount_nonneg", sql`${t.discountCents} >= 0`),
    index("loyalty_redemptions_customer_idx").on(t.customerId),
  ],
);

// ───────────── Sistema ─────────────
export const counters = sqliteTable("counters", {
  name: text("name").primaryKey(),
  value: integer("value").notNull().default(0),
});

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});
