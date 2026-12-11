/** Utilidades SOLO para tests de integración: BD libSQL temporal + fixtures pequeños y deterministas. */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate } from "drizzle-orm/libsql/migrator";
import { createDb, type Db } from "@/lib/db/client";
import {
  categories,
  counters,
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

export async function createTestDb() {
  const dir = mkdtempSync(join(tmpdir(), "rosinelda-test-"));
  const { db, client } = createDb(`file:${join(dir, "test.db")}`);
  await migrate(db, { migrationsFolder: "./drizzle" });
  return {
    db,
    client,
    cleanup() {
      client.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

export const IDS = {
  cashier: "u-cajero",
  admin: "u-admin",
  catHelados: "c-helados",
  catOtros: "c-otros",
  cono: "p-cono", // 200 c, receta: 50 g helado + 1 u cono
  copa: "p-copa", // 350 c, receta: 100 g helado
  agua: "p-agua", // 100 c, sin receta
  viejo: "p-viejo", // inactivo
  helado: "s-helado", // g
  conoU: "s-cono", // u
  consumidorFinal: "cu-cf",
  cliente: "cu-1",
} as const;

/** Borra todo (orden inverso de FKs) y reinserta el fixture base. IVA 15 %, tarjeta 0000 rechazada. */
export async function resetFixtures(
  db: Db,
  opts: { helado?: number; cono?: number } = {},
) {
  await db.delete(paymentAttempts);
  await db.delete(stockMovements);
  await db.delete(invoices);
  await db.delete(saleItems);
  await db.delete(loyaltyRedemptions);
  await db.delete(sales);
  await db.delete(promotions);
  await db.delete(recipeItems);
  await db.delete(products);
  await db.delete(categories);
  await db.delete(supplies);
  await db.delete(customers);
  await db.delete(users);
  await db.delete(settings);
  await db.delete(counters);

  await db.insert(users).values([
    { id: IDS.cashier, email: "caja@test.ec", name: "Cajero", passwordHash: "x", role: "cajero" },
    { id: IDS.admin, email: "admin@test.ec", name: "Admin", passwordHash: "x", role: "admin" },
  ]);
  await db.insert(categories).values([
    { id: IDS.catHelados, name: "Helados", kind: "cono" },
    { id: IDS.catOtros, name: "Otros", kind: "otro" },
  ]);
  await db.insert(products).values([
    { id: IDS.cono, categoryId: IDS.catHelados, name: "Cono", priceCents: 200 },
    { id: IDS.copa, categoryId: IDS.catHelados, name: "Copa", priceCents: 350 },
    { id: IDS.agua, categoryId: IDS.catOtros, name: "Agua", priceCents: 100 },
    { id: IDS.viejo, categoryId: IDS.catOtros, name: "Descontinuado", priceCents: 100, active: false },
  ]);
  await db.insert(supplies).values([
    { id: IDS.helado, name: "Helado base", unit: "g", stockQty: opts.helado ?? 1000 },
    { id: IDS.conoU, name: "Cono de galleta", unit: "u", stockQty: opts.cono ?? 10 },
  ]);
  await db.insert(recipeItems).values([
    { productId: IDS.cono, supplyId: IDS.helado, qty: 50 },
    { productId: IDS.cono, supplyId: IDS.conoU, qty: 1 },
    { productId: IDS.copa, supplyId: IDS.helado, qty: 100 },
  ]);
  await db.insert(customers).values([
    { id: IDS.consumidorFinal, docType: "ruc", docNumber: "9999999999999", name: "Consumidor final" },
    { id: IDS.cliente, docType: "cedula", docNumber: "1000000001", name: "Cliente de prueba" },
  ]);
  await db.insert(settings).values([
    { key: "iva_bps", value: "1500" },
    { key: "discount_max_bps", value: "1000" },
    { key: "card_reject_last4", value: "0000" },
    { key: "invoice_establishment", value: "001" },
    { key: "invoice_point", value: "001" },
  ]);
  await db.insert(counters).values({ name: "invoice", value: 0 });
}
