import { cache } from "react";
import { cookies } from "next/headers";
import { db } from "@/lib/db/client";
import { resolveSessionUser, type SessionUser } from "./session-user";
import { SESSION_COOKIE, SESSION_MAX_AGE_S, signSessionToken } from "./token";

export type { SessionUser };

export async function createSession(user: Pick<SessionUser, "id" | "role">): Promise<void> {
  const token = await signSessionToken({ userId: user.id, role: user.role });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_S,
  });
}

/** Sesión vigente (firma, expiración y usuario activo en BD) o null. Memoizada por petición. */
export const getSession = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return resolveSessionUser(db, token);
});

export async function destroySession(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}
