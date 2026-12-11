import { redirect } from "next/navigation";
import { can, type Action } from "./permissions";
import { getSession, type SessionUser } from "./session";

export class UnauthorizedError extends Error {
  readonly status = 401;
  constructor() {
    super("Sesión requerida");
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenError extends Error {
  readonly status = 403;
  constructor(readonly action: Action) {
    super(`No tienes permiso para esta acción (${action})`);
    this.name = "ForbiddenError";
  }
}

/** Páginas/layouts: sin sesión redirige a /login. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getSession();
  if (!user) redirect("/login");
  return user;
}

/** Páginas: sin permiso redirige a /panel/sin-permiso. */
export async function requirePermission(action: Action): Promise<SessionUser> {
  const user = await requireUser();
  if (!can(user.role, action)) redirect("/panel/sin-permiso");
  return user;
}

/** Server actions / route handlers: lanza UnauthorizedError (401) o ForbiddenError (403). */
export async function assertPermission(action: Action): Promise<SessionUser> {
  const user = await getSession();
  if (!user) throw new UnauthorizedError();
  if (!can(user.role, action)) throw new ForbiddenError(action);
  return user;
}

/** Route handlers: convierte los errores de auth en respuesta JSON 401/403; relanza el resto. */
export function authErrorResponse(err: unknown): Response {
  if (err instanceof UnauthorizedError || err instanceof ForbiddenError) {
    return Response.json({ error: err.message }, { status: err.status });
  }
  throw err;
}
