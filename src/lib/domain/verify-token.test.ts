import { describe, expect, it } from "vitest";
import { requestOrigin, signVerifyToken, verifyUrl, verifyVerifyToken, VERIFY_CONTEXT } from "./verify-token";
import { createHmac } from "node:crypto";

const S1 = "a".repeat(40);
const S2 = "b".repeat(40);
const ID = "0b9f1c2e-7d34-4a58-9d1e-3c6a5f7e8b90";

describe("verify-token", () => {
  it("firma y verifica: <id>.<firma de 24 caracteres base64url>", () => {
    const t = signVerifyToken(ID, S1);
    expect(t).toMatch(new RegExp(`^${ID}\\.[A-Za-z0-9_-]{24}$`));
    expect(verifyVerifyToken(t, S1)).toBe(ID);
  });

  it("oráculo independiente: HMAC con clave derivada de SESSION_SECRET, truncado a 18 bytes", () => {
    const key = createHmac("sha256", S1).update(VERIFY_CONTEXT).digest();
    const sig = createHmac("sha256", key).update(ID).digest().subarray(0, 18).toString("base64url");
    expect(signVerifyToken(ID, S1)).toBe(`${ID}.${sig}`);
    // No es el HMAC directo con el secreto de sesión.
    const direct = createHmac("sha256", S1).update(ID).digest().subarray(0, 18).toString("base64url");
    expect(sig).not.toBe(direct);
  });

  it("es determinista y depende del secreto", () => {
    expect(signVerifyToken(ID, S1)).toBe(signVerifyToken(ID, S1));
    expect(signVerifyToken(ID, S1)).not.toBe(signVerifyToken(ID, S2));
    expect(verifyVerifyToken(signVerifyToken(ID, S1), S2)).toBeNull();
  });

  it("rechaza firma alterada (cada posición) o truncada/extendida", () => {
    const t = signVerifyToken(ID, S1);
    const [id, sig] = t.split(".");
    for (let i = 0; i < sig.length; i++) {
      const c = sig[i] === "A" ? "B" : "A";
      expect(verifyVerifyToken(`${id}.${sig.slice(0, i)}${c}${sig.slice(i + 1)}`, S1)).toBeNull();
    }
    expect(verifyVerifyToken(`${id}.${sig.slice(1)}`, S1)).toBeNull();
    expect(verifyVerifyToken(`${id}.${sig}A`, S1)).toBeNull();
  });

  it("rechaza id alterado con la firma original", () => {
    const [id, sig] = signVerifyToken(ID, S1).split(".");
    expect(verifyVerifyToken(`${id.slice(0, -1)}1.${sig}`, S1)).toBeNull();
    expect(verifyVerifyToken(`otro-id.${sig}`, S1)).toBeNull();
  });

  it("rechaza formatos inválidos sin lanzar", () => {
    const sig = signVerifyToken(ID, S1).split(".")[1];
    for (const bad of ["", ".", ID, `${ID}.`, `.${sig}`, `${ID}.${sig}.x`, `${ID}..${sig}`, `${ID}.${sig}\n`, `${ID} .${sig}`, "a/b.c", "x".repeat(200)]) {
      expect(verifyVerifyToken(bad, S1)).toBeNull();
    }
    expect(verifyVerifyToken(undefined, S1)).toBeNull();
    expect(verifyVerifyToken(42, S1)).toBeNull();
  });

  it("exige un SESSION_SECRET de al menos 32 caracteres", () => {
    expect(() => signVerifyToken(ID, undefined)).toThrow(/SESSION_SECRET/);
    expect(() => signVerifyToken(ID, "corto")).toThrow(/SESSION_SECRET/);
    expect(() => signVerifyToken("id con espacios", S1)).toThrow();
  });
});

describe("requestOrigin / verifyUrl", () => {
  const h = (o: Record<string, string>) => (n: string) => o[n] ?? null;
  const FB = "https://fallback.example/";

  it("usa x-forwarded-host/proto y, si no, host", () => {
    expect(requestOrigin(h({ "x-forwarded-host": "app.example.com", "x-forwarded-proto": "https", host: "internal:3000" }), FB)).toBe("https://app.example.com");
    expect(requestOrigin(h({ host: "app.example.com" }), FB)).toBe("https://app.example.com");
    expect(requestOrigin(h({ host: "localhost:3190" }), FB)).toBe("http://localhost:3190");
    expect(requestOrigin(h({ "x-forwarded-host": "a.com, b.com", "x-forwarded-proto": "https, http" }), FB)).toBe("https://a.com");
  });

  it("sin host válido cae al respaldo (sin barra final)", () => {
    expect(requestOrigin(h({}), FB)).toBe("https://fallback.example");
    expect(requestOrigin(h({ host: "evil.com/<script>" }), FB)).toBe("https://fallback.example");
  });

  it("arma la URL pública", () => {
    expect(verifyUrl("https://x.com/", "t.k")).toBe("https://x.com/verificar/t.k");
  });
});
