import { describe, expect, it } from "vitest";
import { verifyVerifyToken } from "@/lib/domain/verify-token";
import { invoiceQrPayload, qrSvgPath } from "./invoice-qr";

const SECRET = "s".repeat(40);
const base = { invoiceId: "0b9f1c2e-7d34-4a58-9d1e-3c6a5f7e8b90", origin: "https://rosinelda.example", secret: SECRET };

describe("invoiceQrPayload", () => {
  it("es la URL pública de verificación con el token firmado", () => {
    const url = new URL(invoiceQrPayload(base));
    expect(url.origin).toBe("https://rosinelda.example");
    const [, seg, token] = url.pathname.split("/");
    expect(seg).toBe("verificar");
    expect(verifyVerifyToken(token, SECRET)).toBe(base.invoiceId);
  });

  it("no lleva datos personales ni importes: solo el id firmado", () => {
    const out = invoiceQrPayload({ ...base, customerName: "Ana Pérez", docNumber: "1712345678", totalCents: 1234 } as typeof base);
    expect(out).not.toContain("Ana");
    expect(out).not.toContain("1712345678");
    expect(out).not.toContain("1234");
    expect(out).not.toContain("ROSINELDA-DEMO");
  });

  it("respeta el origen de la solicitud (barra final) y rechaza ids inválidos", () => {
    expect(invoiceQrPayload({ ...base, origin: "http://localhost:3190/" })).toMatch(/^http:\/\/localhost:3190\/verificar\//);
    expect(() => invoiceQrPayload({ ...base, invoiceId: "a b" })).toThrow();
  });
});

describe("qrSvgPath", () => {
  it("genera una matriz cuadrada con trazos solo de módulos enteros", () => {
    const { size, d } = qrSvgPath(invoiceQrPayload(base));
    expect(size).toBeGreaterThanOrEqual(21);
    expect((size - 17) % 4).toBe(0); // versión QR válida
    expect(d).toMatch(/^(M\d+ \d+h\d+v1h-\d+z)+$/);
  });

  it("la URL de verificación cabe en un QR escaneable (versión <= 7)", () => {
    const { size } = qrSvgPath(invoiceQrPayload(base));
    expect(size).toBeLessThanOrEqual(45);
  });
});
