/** Hosts de imagen que next.config.ts permite (Vercel Blob público). Mantener sincronizado. */
const BLOB_HOST = "public.blob.vercel-storage.com";

export const IMAGE_URL_HTTPS_MESSAGE = "La imagen debe ser una URL https.";
export const IMAGE_URL_HOST_MESSAGE = "La imagen debe estar alojada en el almacenamiento de la tienda (Vercel Blob); súbala desde el formulario.";

/** Vacío/null se permiten (sin imagen); si hay valor: https y host de Blob. Devuelve el mensaje de error o null. */
export function imageUrlError(u: string | null | undefined): string | null {
  if (!u) return null;
  if (!/^https:\/\/[^\s]+$/.test(u)) return IMAGE_URL_HTTPS_MESSAGE;
  let host: string;
  try {
    host = new URL(u).hostname.toLowerCase();
  } catch {
    return IMAGE_URL_HTTPS_MESSAGE;
  }
  return host === BLOB_HOST || host.endsWith(`.${BLOB_HOST}`) ? null : IMAGE_URL_HOST_MESSAGE;
}
