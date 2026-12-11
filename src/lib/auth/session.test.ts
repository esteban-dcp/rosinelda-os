import { SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import { signSessionToken, verifySessionToken } from "./token";

const SECRET = "x".repeat(40);
const claims = { userId: "u1", role: "admin" } as const;

describe("token de sesión", () => {
  it("acepta una firma válida", async () => {
    const t = await signSessionToken(claims, { secret: SECRET });
    expect(await verifySessionToken(t, { secret: SECRET })).toEqual(claims);
  });

  it("rechaza token manipulado (payload cambiado)", async () => {
    const t = await signSessionToken({ userId: "u1", role: "cajero" }, { secret: SECRET });
    const [h, , s] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ role: "admin", sub: "u1", exp: 9999999999 })).toString("base64url");
    expect(await verifySessionToken(`${h}.${forged}.${s}`, { secret: SECRET })).toBeNull();
  });

  it("rechaza otra clave y basura", async () => {
    const t = await signSessionToken(claims, { secret: SECRET });
    expect(await verifySessionToken(t, { secret: "y".repeat(40) })).toBeNull();
    expect(await verifySessionToken("abc", { secret: SECRET })).toBeNull();
    expect(await verifySessionToken(undefined, { secret: SECRET })).toBeNull();
  });

  it("rechaza token expirado", async () => {
    const t = await signSessionToken(claims, { secret: SECRET, now: Date.now() - 13 * 3600 * 1000 });
    expect(await verifySessionToken(t, { secret: SECRET })).toBeNull();
  });

  it("rechaza algoritmo none/otro rol inválido", async () => {
    const bad = await new SignJWT({ role: "root" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("u1")
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode(SECRET));
    expect(await verifySessionToken(bad, { secret: SECRET })).toBeNull();
  });

  it("falla claro si el secreto falta o es corto", async () => {
    await expect(signSessionToken(claims, { secret: "corto" })).rejects.toThrow(/SESSION_SECRET/);
  });
});
