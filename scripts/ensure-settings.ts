// Añade a la BD de .env.local las claves de ajustes que falten (no pisa las existentes).
// Uso: pnpm tsx scripts/ensure-settings.ts
import "./env";

const REQUIRED: Record<string, string> = {
  business_ruc: "1790000000001",
  business_legal_name: "Rosinelda Heladería S.A. (demostración)",
  // Tope de descuento manual del cajero (1000 bps = 10 %); el administrador no tiene tope.
  discount_max_bps: "1000",
  // Días de cobertura que busca la sugerencia de reposición del inventario (1 a 60).
  reorder_cover_days: "7",
  // Programa de puntos "cada N compras, un helado gratis": activado, N = 10, tope del premio $4,50 (centavos).
  loyalty_enabled: "1",
  loyalty_every: "10",
  loyalty_reward_cap_cents: "450",
};

async function main() {
  const { client } = await import("../src/lib/db/client");
  for (const [key, value] of Object.entries(REQUIRED)) {
    const r = await client.execute({ sql: "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)", args: [key, value] });
    console.log(`${key}: ${r.rowsAffected ? "insertada" : "ya existía"}`);
  }
  client.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
