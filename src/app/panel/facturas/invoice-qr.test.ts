import { describe, expect, it } from "vitest";
import { escapeQrField, invoiceQrPayload, QR_PREFIX, qrSvgPath } from "./invoice-qr";

const base = { numberLabel: "001-001-000000042", totalCents: 1234, createdAt: Date.UTC(2026, 11, 11, 15, 30, 0) };

describe("invoiceQrPayload", () => {
  it("formato exacto: prefijo|número|centavos|fecha ISO", () => {
    expect(invoiceQrPayload(base)).toBe("ROSINELDA-DEMO|001-001-000000042|1234|2026-12-11T15:30:00.000Z");
  });

  it("tiene exactamente 4 campos y solo los datos permitidos (sin cliente, cédula ni cajero)", () => {
    const parts = invoiceQrPayload(base).split("|");
    expect(parts).toHaveLength(4);
    expect(parts[0]).toBe(QR_PREFIX);
    // Aunque se pase un objeto con más datos, el payload ignora todo lo demás.
    const withPersonal = { ...base, customerName: "Ana Pérez", docNumber: "1712345678" } as typeof base;
    const out = invoiceQrPayload(withPersonal);
    expect(out).not.toContain("Ana");
    expect(out).not.toContain("1712345678");
  });

  it("escapa el separador, el % y caracteres de control del número", () => {
    expect(escapeQrField("a|b%c\nd")).toBe("a%7Cb%25c%0Ad");
    const parts = invoiceQrPayload({ ...base, numberLabel: "001|002" }).split("|");
    expect(parts).toHaveLength(4);
    expect(parts[1]).toBe("001%7C002");
  });

  it("total 0 válido; rechaza totales negativos o con decimales y fechas inválidas", () => {
    expect(invoiceQrPayload({ ...base, totalCents: 0 }).split("|")[2]).toBe("0");
    expect(() => invoiceQrPayload({ ...base, totalCents: -1 })).toThrow();
    expect(() => invoiceQrPayload({ ...base, totalCents: 12.5 })).toThrow();
    expect(() => invoiceQrPayload({ ...base, createdAt: Number.NaN })).toThrow();
  });
});

describe("qrSvgPath", () => {
  it("genera una matriz cuadrada con trazos solo de módulos enteros", () => {
    const { size, d } = qrSvgPath(invoiceQrPayload(base));
    expect(size).toBeGreaterThanOrEqual(21);
    expect((size - 17) % 4).toBe(0); // versión QR válida
    expect(d).toMatch(/^(M\d+ \d+h\d+v1h-\d+z)+$/);
  });
});
