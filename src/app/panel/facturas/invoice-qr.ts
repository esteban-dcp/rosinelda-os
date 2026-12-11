import QRCode from "qrcode";

/**
 * Payload del QR de demostración del comprobante. NO es la clave de acceso del SRI:
 * solo identifica la factura dentro de la demo y no lleva datos personales del cliente.
 *
 *   ROSINELDA-DEMO|<n.º factura>|<total en centavos>|<fecha ISO UTC>
 */
export const QR_PREFIX = "ROSINELDA-DEMO";

/** Escapa el separador "|", el "%" y los caracteres de control (percent-encoding). */
export function escapeQrField(value: string): string {
  return value.replace(/[%|\u0000-\u001f\u007f]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`);
}

export function invoiceQrPayload(input: { numberLabel: string; totalCents: number; createdAt: number }): string {
  const { numberLabel, totalCents, createdAt } = input;
  if (!Number.isSafeInteger(totalCents) || totalCents < 0) throw new Error("Total inválido para el QR");
  if (!Number.isFinite(createdAt)) throw new Error("Fecha inválida para el QR");
  return [QR_PREFIX, escapeQrField(numberLabel.trim()), String(totalCents), new Date(createdAt).toISOString()].join("|");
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
