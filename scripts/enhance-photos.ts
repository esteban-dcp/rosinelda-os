// Re-procesa las fotos del sitio desde los ORIGINALES (no desde las versiones ya comprimidas) y las sube a Vercel Blob
// con nombres versionados (-hd). Detalle y uso: docs/fotos.md.
//
//   pnpm tsx scripts/enhance-photos.ts inventory                 # tabla de originales + nitidez base
//   pnpm tsx scripts/enhance-photos.ts build [--only a,b] [--ai-mix 0.7] [--ai-force]   # escribe WebP en el directorio de trabajo
//   pnpm tsx scripts/enhance-photos.ts baseline                  # nitidez/peso de lo que hay ahora en el manifiesto (antes de subir)
//   pnpm tsx scripts/enhance-photos.ts upload                    # sube lo generado y actualiza photo-manifest.json
//
// Variables: ENHANCE_WORK (salida, def. /tmp/rosinelda-enhance), REALESRGAN_DIR (carpeta con el binario
// `realesrgan-ncnn-vulkan` y `models/`; opcional: sin él no se usa IA).
import "./env";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { PRODUCT_PHOTO_FOLDERS, PRODUCT_PHOTOS } from "./photo-map";

const ROOT = join(process.cwd(), "docs/given-refs/Rosinelda -20261211T131146Z-1-001/Rosinelda ");
const PRODUCTS_DIR = join(ROOT, "FOTOS DE PRODUCTO/fotografias exportadas");
const ARTS_DIR = join(ROOT, "FOTOS DE PRODUCTO/ARTES FOTOGRÁFICOS");
const MANIFEST = join(process.cwd(), "src/lib/data/photo-manifest.json");
const WORK = process.env.ENHANCE_WORK ?? join(tmpdir(), "rosinelda-enhance");
const AI_DIR = process.env.REALESRGAN_DIR;
const AI_BIN = AI_DIR ? join(AI_DIR, "realesrgan-ncnn-vulkan") : undefined;

// Parámetros del pipeline (ver docs/fotos.md)
const QUALITY = 86;
const MIN_QUALITY = 74;
const MAX_BYTES = 350 * 1024;
const MAX_SIDE = 2400;
const SHARPEN = { sigma: 1.1, m1: 1.5, m2: 0.9, x1: 2, y2: 10, y3: 20 } as const;

sharp.cache(false);
sharp.concurrency(1);

type Target = { name: string; width: number; path: string };
type Item = { id: string; kind: "product" | "site"; src: string; targets: Target[]; alt: string };

const slugify = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const SITE_SRC: { key: string; src: string; width: number }[] = [
  { key: "portada", src: join(ROOT, "Copia de foto portada ROSINELDA v2.0-07.jpg"), width: 2400 },
  { key: "arte-copa-rosinelda", src: join(ARTS_DIR, "ARTES Rosinelda 1ra parte-06.jpg"), width: 1400 },
  { key: "arte-banana-split", src: join(ARTS_DIR, "ARTES Rosinelda 1ra parte-02.jpg"), width: 1400 },
  { key: "arte-heladitos-de-palo", src: join(ARTS_DIR, "ARTES Rosinelda 1ra parte-05.jpg"), width: 1400 },
  { key: "arte-crepes", src: join(ARTS_DIR, "ARTES Rosinelda 2da parte-05.jpg"), width: 1400 },
  { key: "arte-waffles", src: join(ARTS_DIR, "ARTES Rosinelda 2da parte-06.jpg"), width: 1400 },
];

function items(): Item[] {
  const out: Item[] = [];
  for (const [name, folder] of Object.entries(PRODUCT_PHOTO_FOLDERS)) {
    const pick = PRODUCT_PHOTOS[name];
    const slug = slugify(name);
    out.push({
      id: name,
      kind: "product",
      src: join(PRODUCTS_DIR, folder, pick.file),
      alt: pick.alt,
      targets: [
        { name: "card", width: 1280, path: `products/${slug}-card-hd2.webp` },
        { name: "hero", width: 2400, path: `products/${slug}-hero-hd2.webp` },
      ],
    });
  }
  const manifest = JSON.parse(readFileSync(MANIFEST, "utf8")) as { site: Record<string, { alt: string }> };
  for (const s of SITE_SRC) {
    out.push({
      id: s.key,
      kind: "site",
      src: s.src,
      alt: manifest.site[s.key].alt,
      targets: [{ name: "site", width: s.width, path: `site/${s.key}-${s.width}-hd2.webp` }],
    });
  }
  return out;
}

/** Nitidez base: varianza del Laplaciano en gris, normalizada a 1000 px de ancho para poder comparar tamaños. */
export async function sharpness(input: string | Buffer): Promise<number> {
  const { data } = await sharp(input)
    .rotate()
    .resize({ width: 1000 })
    .greyscale()
    .convolve({ width: 3, height: 3, kernel: [0, 1, 0, 1, -4, 1, 0, 1, 0], scale: 1, offset: 128 })
    .raw()
    .toBuffer({ resolveWithObject: true });
  let sum = 0;
  let sum2 = 0;
  for (const v of data) {
    const d = v - 128;
    sum += d;
    sum2 += d * d;
  }
  const n = data.length;
  return sum2 / n - (sum / n) ** 2;
}

/** Reescala con IA (Real-ESRGAN x4plus, teselas de 256) y devuelve PNG; undefined si no hay binario. */
function aiUpscale(input: Buffer, id: string): Buffer | undefined {
  if (!AI_BIN || !existsSync(AI_BIN)) return undefined;
  const dir = join(WORK, "ai");
  mkdirSync(dir, { recursive: true });
  const inp = join(dir, `${slugify(id)}-in.png`);
  const outp = join(dir, `${slugify(id)}-out.png`);
  writeFileSync(inp, input);
  const r = spawnSync(AI_BIN, ["-i", inp, "-o", outp, "-n", "realesrgan-x4plus", "-s", "4", "-t", "256", "-m", join(AI_DIR!, "models")], {
    stdio: "ignore",
  });
  if (r.status !== 0 || !existsSync(outp)) throw new Error(`realesrgan falló en ${id}`);
  return readFileSync(outp);
}

type Opts = { aiMix: number; aiForce: boolean };

/** Original -> WebP de ancho `width`: Lanczos (+ mezcla con IA solo si el original no alcanza), unsharp suave. */
async function render(src: string, id: string, width: number, opts: Opts): Promise<{ data: Buffer; width: number; height: number; quality: number; ai: boolean }> {
  const meta = await sharp(src, { limitInputPixels: false }).rotate().toBuffer({ resolveWithObject: true });
  const srcW = meta.info.width;
  const target = Math.min(width, MAX_SIDE);
  let base = sharp(meta.data);
  let ai = false;
  // Solo se usa IA cuando el original es más pequeño que el destino (no se inventa detalle si sobran píxeles).
  if (opts.aiForce || srcW < target) {
    const up = aiUpscale(await sharp(meta.data).png().toBuffer(), id);
    if (up) {
      const aiResized = await sharp(up).resize({ width: target, kernel: "lanczos3" }).toBuffer();
      const plain = await sharp(meta.data).resize({ width: target, kernel: "lanczos3" }).toBuffer();
      // mezcla lineal: IA * aiMix + original * (1 - aiMix), con el original como capa semitransparente
      const plainA = await sharp(plain).ensureAlpha(1 - opts.aiMix).toBuffer();
      base = sharp(await sharp(aiResized).composite([{ input: plainA, blend: "over" }]).toBuffer());
      ai = true;
    }
  }
  let w = target;
  let q = QUALITY;
  for (;;) {
    const { data, info } = await base
      .clone()
      .resize({ width: w, withoutEnlargement: !ai, kernel: "lanczos3" })
      .sharpen(SHARPEN)
      .webp({ quality: q, effort: 6, smartSubsample: true })
      .toBuffer({ resolveWithObject: true });
    if (data.length <= MAX_BYTES || (q <= MIN_QUALITY && w < target * 0.7)) return { data, width: info.width, height: info.height, quality: q, ai };
    if (q > MIN_QUALITY) q -= 3;
    else w = Math.round(w * 0.9);
  }
}

const kb = (n: number) => `${(n / 1024).toFixed(0)} KB`;

async function inventory() {
  console.log("| imagen | original | peso orig. | nitidez orig. |");
  for (const it of items()) {
    const m = await sharp(it.src, { limitInputPixels: false }).metadata();
    console.log(`| ${it.id} | ${m.width}x${m.height} | ${kb(statSync(it.src).size)} | ${(await sharpness(it.src)).toFixed(0)} |`);
  }
}

async function baseline() {
  const m = JSON.parse(readFileSync(MANIFEST, "utf8")) as {
    products: Record<string, { card: string; hero: string }>;
    site: Record<string, { url: string }>;
  };
  const urls = [
    ...Object.entries(m.products).flatMap(([k, v]) => [[`${k} card`, v.card], [`${k} hero`, v.hero]]),
    ...Object.entries(m.site).map(([k, v]) => [k, v.url]),
  ];
  for (const [name, url] of urls) {
    const buf = Buffer.from(await (await fetch(url)).arrayBuffer());
    console.log(`${name}: ${kb(buf.length)} nitidez ${(await sharpness(buf)).toFixed(0)}`);
  }
}

async function build(args: string[]) {
  const only = args.includes("--only") ? args[args.indexOf("--only") + 1].split(",") : undefined;
  const opts: Opts = {
    aiMix: args.includes("--ai-mix") ? Number(args[args.indexOf("--ai-mix") + 1]) : 0.7,
    aiForce: args.includes("--ai-force"),
  };
  const report: Record<string, { path: string; bytes: number; width: number; height: number; sharp: number; quality: number; ai: boolean }[]> = {};
  for (const it of items().filter((i) => !only || only.includes(i.id))) {
    report[it.id] = [];
    for (const t of it.targets) {
      const r = await render(it.src, it.id, t.width, opts);
      const file = join(WORK, "out", t.path);
      mkdirSync(join(file, ".."), { recursive: true });
      writeFileSync(file, r.data);
      const s = await sharpness(r.data);
      report[it.id].push({ path: t.path, bytes: r.data.length, width: r.width, height: r.height, sharp: Math.round(s), quality: r.quality, ai: r.ai });
      console.log(`${it.id} ${t.name}: ${r.width}x${r.height} ${kb(r.data.length)} q${r.quality} nitidez ${s.toFixed(0)}${r.ai ? " (IA)" : ""}`);
    }
  }
  writeFileSync(join(WORK, "report.json"), JSON.stringify(report, null, 2));
}

async function upload() {
  const { put } = await import("@vercel/blob");
  if (!process.env.BLOB_READ_WRITE_TOKEN) throw new Error("Falta BLOB_READ_WRITE_TOKEN en .env.local");
  const manifest = JSON.parse(readFileSync(MANIFEST, "utf8")) as {
    products: Record<string, { card: string; hero: string; alt: string }>;
    site: Record<string, { url: string; width: number; height: number; alt: string }>;
  };
  const put1 = async (path: string) => {
    const file = join(WORK, "out", path);
    const res = await put(path, readFileSync(file), {
      access: "public",
      addRandomSuffix: false,
      allowOverwrite: false, // nombres nuevos: nunca pisa los blobs antiguos
      contentType: "image/webp",
      cacheControlMaxAge: 31536000,
    });
    return res.url;
  };
  for (const it of items()) {
    if (!it.targets.every((t) => existsSync(join(WORK, "out", t.path)))) {
      console.warn(`omitido (sin build): ${it.id}`);
      continue;
    }
    if (it.kind === "product") {
      const [card, hero] = [await put1(it.targets[0].path), await put1(it.targets[1].path)];
      manifest.products[it.id] = { ...manifest.products[it.id], card, hero };
    } else {
      const m = await sharp(join(WORK, "out", it.targets[0].path)).metadata();
      manifest.site[it.id] = { ...manifest.site[it.id], url: await put1(it.targets[0].path), width: m.width!, height: m.height! };
    }
    console.log(`subido: ${it.id}`);
  }
  writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + "\n");
}

const cmd = process.argv[2];
const run = cmd === "inventory" ? inventory() : cmd === "baseline" ? baseline() : cmd === "build" ? build(process.argv.slice(3)) : cmd === "upload" ? upload() : Promise.reject(new Error("Uso: inventory | baseline | build | upload"));
run.catch((e) => {
  console.error(e);
  process.exit(1);
});
