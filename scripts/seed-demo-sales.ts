// Historial demo de ventas (~14 días) generado por el MISMO código de producción (createSale, anulación, cocina,
// ingreso de stock) con el reloj inyectado. No borra nada. Uso: pnpm db:seed-demo-sales [--force] [--seed N] [--days N]
import "./env";
import { DemoSalesError, DEFAULT_DAYS, DEFAULT_SEED, generateDemoSales, type DemoSummary } from "./demo-sales";
import { guayaquilDay } from "../src/lib/services/dashboard";

const usd = (c: number) => `$${(c / 100).toFixed(2)}`;
const hhmm = (ms: number) => new Date(ms - 5 * 3_600_000).toISOString().slice(11, 16);

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function print(s: DemoSummary) {
  const p = s.byPayment;
  console.log(`\nVentas completadas: ${s.sales.completed} (+ ${s.sales.voided} anuladas), total ${usd(s.sales.totalCents)}, ticket medio ${usd(s.sales.avgTicketCents)}`);
  console.log(`Rango: ${guayaquilDay(s.firstSaleAt)} ${hhmm(s.firstSaleAt)} a ${guayaquilDay(s.lastSaleAt)} ${hhmm(s.lastSaleAt)} (Guayaquil)`);
  console.log(`Pagos: efectivo ${p.efectivo.count}, tarjeta ${p.tarjeta.count}, transferencia ${p.transferencia.count}; tarjetas rechazadas (0000): ${s.rejectedCardAttempts}`);
  console.log(`Con descuento manual: ${s.sales.discountedByManual}; con promoción: ${s.sales.withPromotion}; ingresos de mercadería: ${s.receipts}`);
  console.log(`Sabores top: ${s.topFlavors.map((f) => `${f.name} (${f.qty})`).join(", ")}`);
  for (const c of s.customers) {
    console.log(`  ${c.name}: ${c.purchases} compras, ciclo ${c.cycle}/${c.every}, canjeados ${c.redeemed}, premios disponibles ${c.available}`);
  }
  const fmt = (l: DemoSummary["lowSupplies"][number]) => `${l.name} ${l.stockQty}/${l.minQty} ${l.unit}`;
  console.log(`Insumos bajo mínimo: ${s.lowSupplies.filter((l) => l.stockQty > 0).map(fmt).join("; ")}`);
  console.log(`Insumos agotados: ${s.lowSupplies.filter((l) => l.stockQty === 0).map(fmt).join("; ")} (los "Helados de palo" no se pueden vender)`);
  console.log(`Cocina: ${s.kitchen.en_preparacion} en preparación, ${s.kitchen.lista} lista, ${s.kitchen.entregada} entregadas`);
}

async function main() {
  const { client, db } = await import("../src/lib/db/client");
  const target = (process.env.TURSO_DATABASE_URL || "file:./local.db").replace(/\/\/.*@/, "//");
  console.log(`Generando historial demo en ${target}`);
  try {
    const summary = await generateDemoSales({
      db,
      nowMs: Date.now(),
      seed: arg("--seed") ? Number(arg("--seed")) : DEFAULT_SEED,
      days: arg("--days") ? Number(arg("--days")) : DEFAULT_DAYS,
      force: process.argv.includes("--force"),
      log: (m) => console.log(m),
    });
    print(summary);
    console.log("\nListo. Verifica con `pnpm db:verify`.");
  } catch (e) {
    if (e instanceof DemoSalesError) {
      console.error(e.message);
      process.exitCode = 1;
    } else {
      throw e;
    }
  } finally {
    client.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
