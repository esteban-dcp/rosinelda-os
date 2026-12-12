/**
 * Token de verificación pública de un comprobante (lógica pura, sin I/O).
 *
 *   token = <idFactura>.<firma>
 *   firma = base64url( HMAC-SHA256( clave, idFactura ) [0..18) )      (18 bytes -> 24 caracteres)
 *   clave = HMAC-SHA256( SESSION_SECRET, "rosinelda:verify:v1" )
 *
 * La clave se DERIVA de SESSION_SECRET (nunca se usa el secreto de sesión directamente) y el token
 * solo prueba que el id fue emitido por este sistema: no lleva datos personales. La comparación es
 * en tiempo constante. Cambiar SESSION_SECRET invalida todos los QR ya impresos.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export const VERIFY_CONTEXT = "rosinelda:verify:v1";
/** Bytes de firma conservados (18 B = 144 bits -> 24 caracteres base64url, sin relleno). */
export const SIGNATURE_BYTES = 18;
export const SIGNATURE_CHARS = 24;
/** Ruta pública (sin sesión) donde se muestra el comprobante verificado. */
export const VERIFY_PATH = "/verificar";

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const SIG_RE = /^[A-Za-z0-9_-]{24}$/;

function derivedKey(secret: string | undefined): Buffer {
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET falta o tiene menos de 32 caracteres (necesario para firmar el QR).");
  }
  return createHmac("sha256", secret).update(VERIFY_CONTEXT).digest();
}

function signature(invoiceId: string, secret: string | undefined): string {
  return createHmac("sha256", derivedKey(secret)).update(invoiceId).digest().subarray(0, SIGNATURE_BYTES).toString("base64url");
}

/** Firma el id de la factura. Lanza si el id no tiene un formato válido o falta el secreto. */
export function signVerifyToken(invoiceId: string, secret: string | undefined = process.env.SESSION_SECRET): string {
  if (!ID_RE.test(invoiceId)) throw new Error("Id de factura inválido para el token de verificación.");
  return `${invoiceId}.${signature(invoiceId, secret)}`;
}

/**
 * Devuelve el id de la factura si el token está bien formado y la firma coincide; si no, null
 * (formato inválido, firma alterada, id alterado: no se distingue el motivo).
 */
export function verifyVerifyToken(token: unknown, secret: string | undefined = process.env.SESSION_SECRET): string | null {
  if (typeof token !== "string" || token.length > 128) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [id, sig] = parts;
  if (!ID_RE.test(id) || !SIG_RE.test(sig)) return null;
  const expected = Buffer.from(signature(id, secret));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given) ? id : null;
}

/** URL pública completa de verificación a partir del origen ("https://host") y el token. */
export function verifyUrl(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, "")}${VERIFY_PATH}/${token}`;
}

const HOST_RE = /^[A-Za-z0-9.-]+(:\d{1,5})?$|^\[[0-9A-Fa-f:]+\](:\d{1,5})?$/;

/**
 * Origen público de la solicitud: x-forwarded-host/proto (o host) y, si no hay un host válido,
 * `fallback` (NEXT_PUBLIC_SITE_URL / siteUrl()). Nunca hardcodea dominios.
 */
export function requestOrigin(get: (name: string) => string | null | undefined, fallback: string): string {
  const first = (v: string | null | undefined) => v?.split(",")[0]?.trim() ?? "";
  const host = first(get("x-forwarded-host")) || first(get("host"));
  if (!host || !HOST_RE.test(host)) return fallback.replace(/\/+$/, "");
  const proto = first(get("x-forwarded-proto")).toLowerCase();
  const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
  const scheme = proto === "http" || proto === "https" ? proto : isLocal ? "http" : "https";
  return `${scheme}://${host}`;
}
