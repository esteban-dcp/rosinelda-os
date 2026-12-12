import { eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { verifyPassword } from "./password";
import type { SessionUser } from "./session-user";

// Limitación de intentos en memoria (por instancia): MAX fallos por IP+email en la ventana.
const MAX_FAILS = 5;
const WINDOW_MS = 10 * 60 * 1000;
// Tope duro de claves: un atacante que rote IP/correo no puede hacer crecer el Map sin límite.
const MAX_KEYS = 5000;
// El Map conserva el orden de inserción y las entradas se (re)crean al abrir la ventana, así que
// van ordenadas por `first`: las caducadas están siempre al principio.
const fails = new Map<string, { count: number; first: number }>();

const rkey = (ip: string, email: string) => `${ip}|${email.toLowerCase()}`;

export function isRateLimited(ip: string, email: string, now = Date.now()): boolean {
  const e = fails.get(rkey(ip, email));
  if (!e) return false;
  if (now - e.first > WINDOW_MS) {
    fails.delete(rkey(ip, email));
    return false;
  }
  return e.count >= MAX_FAILS;
}

function purge(now: number) {
  for (const [k, e] of fails) {
    if (now - e.first <= WINDOW_MS) break;
    fails.delete(k);
  }
  // Si aun así se llena, descarta las más antiguas.
  for (const k of fails.keys()) {
    if (fails.size < MAX_KEYS) break;
    fails.delete(k);
  }
}

/** Exportada solo para pruebas (authenticate la usa tras un fallo). */
export function recordFail(ip: string, email: string, now: number) {
  const k = rkey(ip, email);
  const e = fails.get(k);
  if (e && now - e.first <= WINDOW_MS) {
    e.count++;
    return;
  }
  fails.delete(k); // reinsertar al final para conservar el orden por `first`
  purge(now);
  fails.set(k, { count: 1, first: now });
}

/** Claves en memoria (solo pruebas). */
export function rateLimitSize(): number {
  return fails.size;
}

export function resetRateLimit() {
  fails.clear();
}

// Hash ficticio válido: se verifica igual cuando el usuario no existe (tiempo similar).
const DUMMY_HASH = "scrypt$16384$AAAAAAAAAAAAAAAAAAAAAA$" + "A".repeat(86);

export type AuthResult =
  | { ok: true; user: SessionUser }
  | { ok: false; reason: "invalid" | "rate_limited" };

/** Valida credenciales. Mismo resultado para usuario inexistente, inactivo o contraseña errónea. */
export async function authenticate(
  db: Db,
  input: { email: string; password: string; ip: string },
): Promise<AuthResult> {
  const email = input.email.trim().toLowerCase();
  if (isRateLimited(input.ip, email)) return { ok: false, reason: "rate_limited" };
  const [u] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  const valid = await verifyPassword(input.password, u?.passwordHash ?? DUMMY_HASH);
  if (!u || !u.active || !valid) {
    recordFail(input.ip, email, Date.now());
    return { ok: false, reason: "invalid" };
  }
  fails.delete(rkey(input.ip, email));
  return { ok: true, user: { id: u.id, email: u.email, name: u.name, role: u.role } };
}
