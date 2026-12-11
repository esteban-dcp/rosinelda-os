/**
 * PWA: genera los íconos del manifest (src/app/manifest.ts) a partir de public/brand/emblem.svg.
 *
 *   node scripts/logo-assets.mjs   # primero, si cambió el logo
 *   node scripts/pwa-assets.mjs
 *
 * Escribe en public/icons/:
 *   - icon-192.png, icon-512.png            purpose "any": emblema sobre plato blanco circular
 *   - maskable-192.png, maskable-512.png    purpose "maskable": fondo blanco a sangre, emblema
 *                                           dentro del círculo seguro (80 % central, margen 20 %)
 *   - monochrome-512.png                    purpose "monochrome": silueta blanca (solo cuenta el alfa)
 *   - shortcut-{vender,facturas,resumen}.png  96×96 para los accesos directos
 * Colores: los del logo (paleta del Vibe Pack), sin tonos nuevos.
 */
import { mkdirSync, readFileSync } from "node:fs";
import sharp from "sharp";

const ROOT = new URL("../", import.meta.url);
const OUT = new URL("public/icons/", ROOT);
mkdirSync(OUT, { recursive: true });

const PLATE = "#FFFFFF"; // --rosi-blanco
const RED = "#BB1F34"; // --brand-1

const emblem = readFileSync(new URL("public/brand/emblem.svg", ROOT), "utf8");
const [, , EW, EH] = emblem.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number);

/** Emblema rasterizado con alto `h` px (fondo transparente). */
const emblemPng = (h, svg = emblem) =>
  sharp(Buffer.from(svg), { density: Math.max(72, Math.ceil((72 * h) / EH) * 2) })
    .resize({ height: h })
    .png()
    .toBuffer();

const out = (name) => new URL(name, OUT).pathname;

async function composeOn(size, bgSvg, emblemH) {
  const e = await emblemPng(emblemH);
  const { width } = await sharp(e).metadata();
  return sharp(Buffer.from(bgSvg))
    .composite([{ input: e, left: Math.round((size - width) / 2), top: Math.round((size - emblemH) / 2) }])
    .png({ compressionLevel: 9 });
}

for (const size of [192, 512]) {
  // any: plato blanco circular (como el BrandMark del panel), esquinas transparentes.
  const plate = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="${PLATE}"/></svg>`;
  await (await composeOn(size, plate, Math.round(size * 0.72))).toFile(out(`icon-${size}.png`));

  // maskable: fondo a sangre; el emblema (rectangular) cabe en el círculo de diámetro 80 %:
  // alto = 0,8 · tamaño · EH / diagonal(EW, EH).
  const full = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" fill="${PLATE}"/></svg>`;
  const h = Math.floor((0.8 * size * EH) / Math.hypot(EW, EH));
  await (await composeOn(size, full, h)).toFile(out(`maskable-${size}.png`));
}

// monochrome: máscara en orden de pintado (los trazos blancos del logo son huecos) y relleno blanco.
{
  const vb = emblem.match(/viewBox="([^"]+)"/)[1];
  const paths = [...emblem.matchAll(/<path d="([^"]+)" fill="([^"]+)"\/>/g)]
    .map(([, d, fill]) => `<path d="${d}" fill="${fill.toUpperCase() === "#FFFFFF" ? "#000" : "#fff"}"/>`)
    .join("");
  const [x, y, w, hh] = vb.split(/\s+/).map(Number);
  const mono = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}"><mask id="m" maskUnits="userSpaceOnUse" x="${x}" y="${y}" width="${w}" height="${hh}">${paths}</mask><rect x="${x}" y="${y}" width="${w}" height="${hh}" fill="#fff" mask="url(#m)"/></svg>`;
  const size = 512;
  const h = Math.round(size * 0.72);
  const e = await emblemPng(h, mono);
  const { width } = await sharp(e).metadata();
  await sharp({ create: { width: size, height: size, channels: 4, background: "#ffffff00" } })
    .composite([{ input: e, left: Math.round((size - width) / 2), top: Math.round((size - h) / 2) }])
    .png({ compressionLevel: 9 })
    .toFile(out("monochrome-512.png"));
}

// Accesos directos: círculo rojo de la marca con el ícono del panel en blanco (trazos de icons.tsx).
const GLYPHS = {
  vender: '<path d="M7 10a5 5 0 0 1 10 0"/><path d="M6.5 10h11L12 22 6.5 10Z"/><path d="M9 13.5l4.5 3M15 13.5l-4.5 3"/>',
  facturas: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  resumen: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
};
for (const [name, glyph] of Object.entries(GLYPHS)) {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">` +
    `<circle cx="48" cy="48" r="48" fill="${RED}"/>` +
    `<g transform="translate(24 24) scale(2)" fill="none" stroke="${PLATE}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${glyph}</g>` +
    `</svg>`;
  await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(out(`shortcut-${name}.png`));
}

console.log("Íconos PWA generados en public/icons/");
