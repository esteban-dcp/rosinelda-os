/**
 * Núcleo puro del exportador CSV (RFC 4180, UTF-8 con BOM para Excel).
 * - Comillas dobles para celdas con coma, comilla, CR o LF (la comilla se duplica); filas separadas por CRLF.
 * - Protección contra inyección de fórmulas: una celda de TEXTO que empiece por = + - @ tab o CR se
 *   prefija con `'` para que Excel/Sheets no la evalúe. Los números y los importes no se tocan.
 * - Dinero: entero de centavos → "12.50" (dólares con 2 decimales), solo con enteros (sin coma flotante).
 */

/** Celda numérica ya formateada (no se prefija aunque empiece por "-"). */
export type NumericCell = { readonly numeric: string };
export type CsvCell = string | number | NumericCell | null | undefined;

export const CSV_BOM = "﻿";
const FORMULA_START = /^[=+\-@\t\r]/;

/** Importe en dólares con 2 decimales a partir de centavos enteros: 1250 → 12.50; −5 → −0.05. */
export function centsToDollars(cents: number): string {
  if (!Number.isSafeInteger(cents)) throw new RangeError("El importe debe ser un entero de centavos.");
  const abs = Math.abs(cents);
  const rest = abs % 100;
  const dollars = (abs - rest) / 100;
  return `${cents < 0 ? "-" : ""}${dollars}.${String(rest).padStart(2, "0")}`;
}

/** Celda de importe (centavos → dólares con 2 decimales). */
export const usd = (cents: number): NumericCell => ({ numeric: centsToDollars(cents) });

/** Neutraliza una celda de texto que Excel/Sheets interpretarían como fórmula. */
export function neutralizeFormula(text: string): string {
  return FORMULA_START.test(text) ? `'${text}` : text;
}

export function csvCell(value: CsvCell): string {
  if (value === null || value === undefined) return "";
  let text: string;
  if (typeof value === "object") text = value.numeric;
  else if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new RangeError("Número no finito en CSV.");
    text = String(value);
  } else text = neutralizeFormula(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export const csvRow = (cells: readonly CsvCell[]): string => cells.map(csvCell).join(",");

/** Documento completo: BOM + filas separadas por CRLF (con CRLF final). */
export function toCsv(header: readonly string[], rows: readonly (readonly CsvCell[])[]): string {
  return CSV_BOM + [header, ...rows].map(csvRow).join("\r\n") + "\r\n";
}
