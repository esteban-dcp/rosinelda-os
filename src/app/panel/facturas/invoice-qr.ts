import QRCode from "qrcode";
import { signVerifyToken, verifyUrl } from "@/lib/domain/verify-token";

/**
 * Payload del QR del comprobante: la URL pública de verificación `<origen>/verificar/<id>.<firma>`
 * (ver domain/verify-token.ts). Al escanearlo se abre una página sin sesión que confirma si la
 * factura existe y su estado. No lleva datos personales ni el motivo de anulación.
 * `origin` sale de la solicitud (nunca hardcodeado); `secret` por defecto es SESSION_SECRET.
 */
export function invoiceQrPayload(input: { invoiceId: string; origin: string; secret?: string }): string {
  return verifyUrl(input.origin, signVerifyToken(input.invoiceId, input.secret));
}

/**
 * Matriz del QR como un único trazo SVG (1 unidad = 1 módulo), generado en servidor sin JS de cliente.
 * Devuelve el lado en módulos (sin margen) y el atributo `d`.
 */
export function qrSvgPath(text: string): { size: number; d: string } {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: "M" });
  const { size, data } = modules;
  let d = "";
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!data[y * size + x]) continue;
      // Agrupa módulos oscuros contiguos de la fila en un solo rectángulo.
      let run = 1;
      while (x + run < size && data[y * size + x + run]) run++;
      d += `M${x} ${y}h${run}v1h-${run}z`;
      x += run - 1;
    }
  }
  return { size, d };
}
