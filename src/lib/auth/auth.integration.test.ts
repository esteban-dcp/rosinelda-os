import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { users } from "@/lib/db/schema";
import { createTestDb, IDS, resetFixtures } from "@/lib/services/test-fixtures";
import { authenticate, resetRateLimit } from "./login-core";
import { hashPassword } from "./password";
import { resolveSessionUser } from "./session-user";
import { signSessionToken } from "./token";

const SECRET = "s".repeat(40);
let t: Awaited<ReturnType<typeof createTestDb>>;

beforeAll(async () => {
  t = await createTestDb();
});
afterAll(() => t.cleanup());

beforeEach(async () => {
  resetRateLimit();
  await resetFixtures(t.db);
  const passwordHash = await hashPassword("Clave-Correcta#1");
  await t.db.update(users).set({ passwordHash });
});

const login = (email: string, password: string) => authenticate(t.db, { email, password, ip: "1.1.1.1" });

describe("login", () => {
  it("credenciales correctas", async () => {
    const r = await login("admin@test.ec", "Clave-Correcta#1");
    expect(r).toMatchObject({ ok: true, user: { id: IDS.admin, role: "admin" } });
  });

  it("correo insensible a mayúsculas", async () => {
    expect((await login(" CAJA@test.ec ", "Clave-Correcta#1")).ok).toBe(true);
  });

  it("contraseña incorrecta y usuario inexistente dan el mismo fallo", async () => {
    expect(await login("admin@test.ec", "mala")).toEqual({ ok: false, reason: "invalid" });
    expect(await login("nadie@test.ec", "mala")).toEqual({ ok: false, reason: "invalid" });
  });

  it("usuario inactivo no entra aunque la clave sea correcta", async () => {
    await t.db.update(users).set({ active: false }).where(eq(users.id, IDS.cashier));
    expect(await login("caja@test.ec", "Clave-Correcta#1")).toEqual({ ok: false, reason: "invalid" });
  });

  it("bloquea tras 5 fallos por IP+correo", async () => {
    for (let i = 0; i < 5; i++) await login("admin@test.ec", "mala");
    expect(await login("admin@test.ec", "Clave-Correcta#1")).toEqual({ ok: false, reason: "rate_limited" });
  });
});

describe("resolveSessionUser", () => {
  const token = (userId: string, role: "admin" | "cajero" = "admin") =>
    signSessionToken({ userId, role }, { secret: SECRET });

  it("acepta usuario activo y toma el rol de la BD", async () => {
    const u = await resolveSessionUser(t.db, await token(IDS.cashier, "admin"), { secret: SECRET });
    expect(u).toMatchObject({ id: IDS.cashier, role: "cajero" });
  });

  it("rechaza usuario inactivo", async () => {
    await t.db.update(users).set({ active: false }).where(eq(users.id, IDS.admin));
    expect(await resolveSessionUser(t.db, await token(IDS.admin), { secret: SECRET })).toBeNull();
  });

  it("rechaza usuario eliminado", async () => {
    const tk = await token(IDS.admin);
    await t.db.delete(users).where(eq(users.id, IDS.admin));
    expect(await resolveSessionUser(t.db, tk, { secret: SECRET })).toBeNull();
  });

  it("rechaza token inválido", async () => {
    expect(await resolveSessionUser(t.db, "basura", { secret: SECRET })).toBeNull();
  });
});
