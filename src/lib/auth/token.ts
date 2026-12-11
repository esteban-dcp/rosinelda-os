import { SignJWT, jwtVerify } from "jose";
import type { Role } from "./permissions";

export const SESSION_COOKIE = "rs_session";
export const SESSION_MAX_AGE_S = 12 * 60 * 60;

export interface SessionClaims {
  userId: string;
  role: Role;
}

function key(secret = process.env.SESSION_SECRET): Uint8Array {
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET falta o tiene menos de 32 caracteres (configúralo en .env.local / Vercel).");
  }
  return new TextEncoder().encode(secret);
}

export async function signSessionToken(
  claims: SessionClaims,
  opts: { secret?: string; maxAgeS?: number; now?: number } = {},
): Promise<string> {
  const iat = Math.floor((opts.now ?? Date.now()) / 1000);
  return new SignJWT({ role: claims.role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.userId)
    .setIssuedAt(iat)
    .setExpirationTime(iat + (opts.maxAgeS ?? SESSION_MAX_AGE_S))
    .sign(key(opts.secret));
}

/** Devuelve las claims o null si la firma es inválida, está manipulada o expiró. */
export async function verifySessionToken(
  token: string | undefined | null,
  opts: { secret?: string } = {},
): Promise<SessionClaims | null> {
  if (!token) return null;
  const secretKey = key(opts.secret); // si falta el secreto, falla claro (no silencia)
  try {
    const { payload } = await jwtVerify(token, secretKey, { algorithms: ["HS256"] });
    const role = payload.role;
    if (!payload.sub || (role !== "admin" && role !== "cajero")) return null;
    return { userId: payload.sub, role };
  } catch {
    return null;
  }
}
