import { and, eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import type { Role } from "./permissions";
import { verifySessionToken } from "./token";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}

/** Verifica el token y que el usuario siga existiendo y activo; el rol sale de la BD (no del token). */
export async function resolveSessionUser(
  db: Db,
  token: string | undefined | null,
  opts: { secret?: string } = {},
): Promise<SessionUser | null> {
  const claims = await verifySessionToken(token, opts);
  if (!claims) return null;
  const [u] = await db
    .select({ id: users.id, email: users.email, name: users.name, role: users.role })
    .from(users)
    .where(and(eq(users.id, claims.userId), eq(users.active, true)))
    .limit(1);
  return u ?? null;
}
