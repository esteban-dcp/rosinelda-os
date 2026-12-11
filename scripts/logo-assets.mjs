/**
 * VIBE-PACK: genera todos los recursos del logo a partir del SVG del Vibe Pack.
 *
 *   pnpm dlx svgo@3 --config scripts/svgo.logo.mjs -i <logo-original.svg> -o public/brand/logo.svg
 *   node scripts/logo-assets.mjs
 *
 * Lee public/brand/logo.svg (ya optimizado) y escribe:
 *   - public/brand/emblem.svg          solo el helado + banda "desde 1988" (tamaños pequeños)
 *   - src/app/icon.svg                 favicon (emblema, viewBox cuadrado)
 *   - src/app/apple-icon.png           180×180 sobre blanco
 *   - src/app/opengraph-image.png      1200×630 con el logo y la paleta
 *   - src/components/brand/logo-paths.ts  trazos para el logo inline animado (LogoReveal)
 *
 * Cada trazo conserva su orden de pintado y recibe un grupo de aparición (--g):
 *   0 nombre y arcos · 1 base del helado · 2 beige · 3 café claro · 4 amarillo · 5 rojo
 *   6 texto de la banda · 7 lema celeste.
 */
import { readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const ROOT = new URL("../", import.meta.url);
const src = readFileSync(new URL("public/brand/logo.svg", ROOT), "utf8");
const viewBox = src.match(/viewBox="([^"]+)"/)[1];
const [, , VW, VH] = viewBox.split(/\s+/).map(Number);

// Zona del emblema (helado + banda) en coordenadas del logo original.
const EMBLEM_ZONE = { x0: 700, y0: 600, x1: 1780, y1: 1900 };
const BAND_TOP = 1640; // por debajo: texto "desde 1988"

// HEX del logo -> token de brand.css
const TONE = {
  "#61340E": "rosi-cafe",
  "#875C38": "rosi-cafe-claro",
  "#D9C090": "rosi-beige",
  "#BB1F34": "brand-1",
  "#7DCBE3": "brand-2",
  "#FBD356": "brand-3",
  "#FFFFFF": "rosi-blanco",
};
const SWIRL_GROUP = { "#FFFFFF": 1, "#61340E": 1, "#D9C090": 2, "#875C38": 3, "#FBD356": 4, "#BB1F34": 5 };

const raw = [...src.matchAll(/<path\b[^>]*\/>/g)].map((m) => m[0]);
const paths = [];
for (const tag of raw) {
  const d = tag.match(/\bd="([^"]+)"/)[1];
  const fill = tag.match(/\bfill="([^"]+)"/)[1].toUpperCase();
  if (!TONE[fill]) throw new Error(`Color fuera de la paleta del logo: ${fill}`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${VW / 2}" height="${VH / 2}"><rect width="${VW}" height="${VH}" fill="#fff"/><path d="${d}"/></svg>`;
  const { info } = await sharp(Buffer.from(svg)).trim({ threshold: 10 }).toBuffer({ resolveWithObject: true });
  const x0 = -info.trimOffsetLeft * 2;
  const y0 = -info.trimOffsetTop * 2;
  const box = { x0, y0, x1: x0 + info.width * 2, y1: y0 + info.height * 2 };
  const emblem =
    fill !== "#7DCBE3" && box.x0 >= EMBLEM_ZONE.x0 && box.y0 >= EMBLEM_ZONE.y0 && box.x1 <= EMBLEM_ZONE.x1 && box.y1 <= EMBLEM_ZONE.y1;
  const g = fill === "#7DCBE3" ? 7 : !emblem ? 0 : box.y0 >= BAND_TOP ? 6 : SWIRL_GROUP[fill];
  paths.push({ d, fill, tone: TONE[fill], g, emblem, box });
}

const em = paths.filter((p) => p.emblem);
const pad = 24;
const ex0 = Math.min(...em.map((p) => p.box.x0)) - pad;
const ey0 = Math.min(...em.map((p) => p.box.y0)) - pad;
const ex1 = Math.max(...em.map((p) => p.box.x1)) + pad;
const ey1 = Math.max(...em.map((p) => p.box.y1)) + pad;
const EMBLEM_VB = `${ex0} ${ey0} ${ex1 - ex0} ${ey1 - ey0}`;
const side = Math.max(ex1 - ex0, ey1 - ey0);
const ICON_VB = `${Math.round((ex0 + ex1 - side) / 2)} ${Math.round((ey0 + ey1 - side) / 2)} ${side} ${side}`;

const svgFile = (vb, list) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}">${list.map((p) => `<path d="${p.d}" fill="${p.fill}"/>`).join("")}</svg>\n`;

const emblemSvg = svgFile(EMBLEM_VB, em);
writeFileSync(new URL("public/brand/emblem.svg", ROOT), emblemSvg);
writeFileSync(new URL("src/app/icon.svg", ROOT), svgFile(ICON_VB, em));

// apple-icon: emblema sobre blanco (iOS no admite transparencia).
const iconSvg = Buffer.from(svgFile(ICON_VB, em));
const apple = await sharp(iconSvg, { density: 72 }).resize(148, 148, { fit: "contain", background: "#ffffff00" }).png().toBuffer();
await sharp({ create: { width: 180, height: 180, channels: 4, background: "#ffffff" } })
  .composite([{ input: apple, left: 16, top: 16 }])
  .png()
  .toFile(new URL("src/app/apple-icon.png", ROOT).pathname);

// opengraph-image: logo completo sobre blanco con franjas rojo / amarillo / celeste.
const W = 1200;
const H = 630;
const logo = await sharp(Buffer.from(src), { density: 72 }).resize({ height: 500 }).png().toBuffer();
const logoMeta = await sharp(logo).metadata();
const stripes = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">` +
    `<rect width="${W}" height="${H}" fill="#FFFFFF"/>` +
    `<circle cx="1120" cy="70" r="190" fill="#FBD356"/>` +
    `<circle cx="70" cy="600" r="160" fill="#7DCBE3"/>` +
    `<rect y="${H - 26}" width="${W / 3}" height="26" fill="#BB1F34"/>` +
    `<rect x="${W / 3}" y="${H - 26}" width="${W / 3}" height="26" fill="#FBD356"/>` +
    `<rect x="${(2 * W) / 3}" y="${H - 26}" width="${W / 3}" height="26" fill="#7DCBE3"/>` +
    `</svg>`,
);
await sharp(stripes)
  .composite([{ input: logo, left: Math.round((W - logoMeta.width) / 2), top: 40 }])
  .png({ compressionLevel: 9 })
  .toFile(new URL("src/app/opengraph-image.png", ROOT).pathname);

// Trazos para el logo inline (componente LogoSvg).
const ts = `// Generado por scripts/logo-assets.mjs a partir de public/brand/logo.svg. No editar a mano.
// VIBE-PACK: logo. tone = token de color en brand.css; g = grupo de aparición; e = parte del emblema.

export type LogoTone = ${[...new Set(Object.values(TONE))].map((t) => JSON.stringify(t)).join(" | ")};
export interface LogoPath {
  d: string;
  tone: LogoTone;
  g: number;
  e: boolean;
}

export const LOGO_VIEWBOX = ${JSON.stringify(viewBox)};
export const EMBLEM_VIEWBOX = ${JSON.stringify(EMBLEM_VB)};

export const LOGO_PATHS: LogoPath[] = [
${paths.map((p) => `  { tone: ${JSON.stringify(p.tone)}, g: ${p.g}, e: ${p.emblem}, d: ${JSON.stringify(p.d)} },`).join("\n")}
];
`;
writeFileSync(new URL("src/components/brand/logo-paths.ts", ROOT), ts);

console.log({ paths: paths.length, emblem: em.length, EMBLEM_VB, ICON_VB, groups: paths.map((p) => p.g).join("") });
