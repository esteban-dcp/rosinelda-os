// Optimiza las fotos del cliente (WebP), las sube a Vercel Blob y escribe src/lib/data/photo-manifest.json.
// Uso: pnpm tsx scripts/upload-photos.ts [--force]   (idempotente: omite lo ya subido con el mismo tamaño)
import "./env";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { head, put } from "@vercel/blob";
import sharp from "sharp";
import { PRODUCT_PHOTO_FOLDERS, PRODUCT_PHOTOS } from "./photo-map";

const ROOT = join(process.cwd(), "docs/given-refs/Rosinelda -20261211T131146Z-1-001/Rosinelda ");
const PRODUCTS_DIR = join(ROOT, "FOTOS DE PRODUCTO/fotografias exportadas");
const ARTS_DIR = join(ROOT, "FOTOS DE PRODUCTO/ARTES FOTOGRÁFICOS");
const MANIFEST = join(process.cwd(), "src/lib/data/photo-manifest.json");
const FORCE = process.argv.includes("--force");

type Site = { key: string; src: string; width: number; alt: string };
const SITE: Site[] = [
  { key: "portada", src: join(ROOT, "Copia de foto portada ROSINELDA v2.0-07.jpg"), width: 1920, alt: "Portada de La Rosinelda: 'El placer de saborear', con afogato, copa Frisky, waffles, helados de palo, ensalada de frutas y granizado en círculos" },
  { key: "arte-copa-rosinelda", src: join(ARTS_DIR, "ARTES Rosinelda 1ra parte-06.jpg"), width: 1200, alt: "Arte de marca de la Copa Rosinelda con el lema 'El placer de saborear'" },
  { key: "arte-banana-split", src: join(ARTS_DIR, "ARTES Rosinelda 1ra parte-02.jpg"), width: 1200, alt: "Arte de marca del Banana Split con bolas de helado y queso rallado" },
  { key: "arte-heladitos-de-palo", src: join(ARTS_DIR, "ARTES Rosinelda 1ra parte-05.jpg"), width: 1200, alt: "Arte de marca de los heladitos de palo de tres sabores" },
  { key: "arte-crepes", src: join(ARTS_DIR, "ARTES Rosinelda 2da parte-05.jpg"), width: 1200, alt: "Arte de marca del crepe con helado de vainilla, fresas y arándanos" },
  { key: "arte-waffles", src: join(ARTS_DIR, "ARTES Rosinelda 2da parte-06.jpg"), width: 1200, alt: "Arte de marca del waffle con helado, banana, fresas y arándanos" },
];

sharp.cache(false);
sharp.concurrency(1);

async function webp(src: string, width: number, quality: number) {
  const { data, info } = await sharp(src, { limitInputPixels: false })
    .rotate()
    .resize({ width, withoutEnlargement: true })
    .webp({ quality, effort: 5 })
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

async function upload(pathname: string, data: Buffer): Promise<string> {
  if (!FORCE) {
    try {
      const existing = await head(pathname);
      if (existing.size === data.length) return existing.url;
    } catch {
      // no existe: se sube
    }
  }
  const res = await put(pathname, data, {
    access: "public",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "image/webp",
    cacheControlMaxAge: 31536000,
  });
  return res.url;
}

const slugify = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

async function main() {
  if (!process.env.BLOB_READ_WRITE_TOKEN) throw new Error("Falta BLOB_READ_WRITE_TOKEN en .env.local");
  const products: Record<string, { card: string; hero: string; alt: string }> = {};
  const site: Record<string, { url: string; width: number; height: number; alt: string }> = {};
  let count = 0;
  let bytes = 0;

  for (const [name, folder] of Object.entries(PRODUCT_PHOTO_FOLDERS)) {
    const pick = PRODUCT_PHOTOS[name];
    const src = pick && join(PRODUCTS_DIR, folder, pick.file);
    if (!pick || !existsSync(src)) {
      console.warn(`SIN FOTO: ${name}`);
      continue;
    }
    const slug = slugify(name);
    const card = await webp(src, 800, 78);
    const hero = await webp(src, 1600, 80);
    const cardUrl = await upload(`products/${slug}-card.webp`, card.data);
    const heroUrl = await upload(`products/${slug}-hero.webp`, hero.data);
    products[name] = { card: cardUrl, hero: heroUrl, alt: pick.alt };
    count += 2;
    bytes += card.data.length + hero.data.length;
    console.log(`${name}: card ${(card.data.length / 1024).toFixed(0)} KB, hero ${(hero.data.length / 1024).toFixed(0)} KB`);
  }

  for (const s of SITE) {
    if (!existsSync(s.src)) {
      console.warn(`SIN ARCHIVO: ${s.key}`);
      continue;
    }
    const img = await webp(s.src, s.width, 80);
    const url = await upload(`site/${s.key}-${s.width}.webp`, img.data);
    site[s.key] = { url, width: img.width, height: img.height, alt: s.alt };
    count += 1;
    bytes += img.data.length;
    console.log(`site/${s.key}: ${(img.data.length / 1024).toFixed(0)} KB`);
  }

  writeFileSync(MANIFEST, JSON.stringify({ products, site }, null, 2) + "\n");
  console.log(`Listo: ${count} imágenes, ${(bytes / 1024 / 1024).toFixed(2)} MB, ${Object.keys(products).length} productos.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
