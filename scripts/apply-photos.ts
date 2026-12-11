// Actualiza products.image_url desde src/lib/data/photo-manifest.json (UPDATE por nombre, sin borrar datos).
// Uso: pnpm tsx scripts/apply-photos.ts
import "./env";
import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { client, db } from "../src/lib/db/client";
import { products } from "../src/lib/db/schema";

async function main() {
  const manifest = JSON.parse(readFileSync("src/lib/data/photo-manifest.json", "utf8")) as {
    products: Record<string, { card: string }>;
  };
  const rows = await db.select({ id: products.id, name: products.name }).from(products);
  const byName = new Map(rows.map((r) => [r.name, r.id]));
  let updated = 0;
  for (const [name, photo] of Object.entries(manifest.products)) {
    const id = byName.get(name);
    if (!id) {
      console.warn(`Producto no encontrado en la BD: ${name}`);
      continue;
    }
    await db.update(products).set({ imageUrl: photo.card }).where(eq(products.id, id));
    updated++;
  }
  const all = await db.select({ name: products.name, imageUrl: products.imageUrl }).from(products);
  const without = all.filter((p) => !p.imageUrl).map((p) => p.name);
  console.log(`Actualizados: ${updated}. Con imagen: ${all.length - without.length}/${all.length}.`);
  console.log(`Sin foto: ${without.join(", ")}`);
}

main()
  .then(() => client.close())
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
