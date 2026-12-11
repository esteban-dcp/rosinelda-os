/**
 * Imágenes de producto: validación por firma de bytes + optimización (sharp) + subida.
 * El uploader se inyecta (en producción, Vercel Blob) para poder probar sin red.
 */
import sharp from "sharp";
import { DomainError } from "@/lib/domain/errors";

export const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
export const IMAGE_WIDTH = 800;
export const IMAGE_QUALITY = 78;
/** Tope de píxeles de entrada (anti "decompression bomb"). */
const MAX_INPUT_PIXELS = 50_000_000;

export type DetectedType = "jpeg" | "png" | "webp";

/** Tipo real por firma (magic bytes); ignora extensión y Content-Type declarados. */
export function detectImageType(b: Uint8Array): DetectedType | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (
    b.length >= 8 &&
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)
  ) {
    return "png";
  }
  if (
    b.length >= 12 &&
    String.fromCharCode(...b.subarray(0, 4)) === "RIFF" &&
    String.fromCharCode(...b.subarray(8, 12)) === "WEBP"
  ) {
    return "webp";
  }
  return null;
}

export function validateImage(b: Uint8Array): DetectedType {
  if (b.length === 0) throw new DomainError("IMAGEN_VACIA", "El archivo está vacío.");
  if (b.length > MAX_IMAGE_BYTES) throw new DomainError("IMAGEN_GRANDE", "La imagen pesa más de 6 MB.");
  const t = detectImageType(b);
  if (!t) throw new DomainError("IMAGEN_TIPO", "Solo se aceptan imágenes JPEG, PNG o WebP.");
  return t;
}

/** WebP de 800 px de ancho (sin ampliar), respetando la rotación EXIF. */
export async function optimizeImage(input: Uint8Array): Promise<Buffer> {
  try {
    return await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS })
      .rotate()
      .resize({ width: IMAGE_WIDTH, withoutEnlargement: true })
      .webp({ quality: IMAGE_QUALITY })
      .toBuffer();
  } catch {
    throw new DomainError("IMAGEN_CORRUPTA", "No se pudo leer la imagen; puede estar dañada.");
  }
}

export function slugify(s: string): string {
  const slug = s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return slug || "producto";
}

export type Uploader = (pathname: string, data: Buffer) => Promise<string>;

export async function processProductImage(
  bytes: Uint8Array,
  productName: string,
  upload: Uploader,
  now: () => number = Date.now,
): Promise<{ url: string; pathname: string; bytes: number }> {
  validateImage(bytes);
  const data = await optimizeImage(bytes);
  const pathname = `products/${slugify(productName)}-${now()}.webp`;
  const url = await upload(pathname, data);
  return { url, pathname, bytes: data.length };
}
