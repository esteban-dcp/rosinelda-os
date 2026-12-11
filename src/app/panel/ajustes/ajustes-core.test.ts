import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { settings } from "@/lib/db/schema";
import { createTestDb, IDS, resetFixtures } from "@/lib/services/test-fixtures";
import { runSaveSettings } from "./ajustes-core";

let db: Db;
let cleanup: () => void;
beforeAll(async () => {
  const t = await createTestDb();
  db = t.db;
  cleanup = t.cleanup;
});
afterAll(() => cleanup());
beforeEach(() => resetFixtures(db));

const admin = () => ({ db, role: "admin" as const, userId: IDS.admin });
const cashier = () => ({ db, role: "cajero" as const, userId: IDS.cashier });
const snapshot = async () => JSON.stringify(await db.select().from(settings).orderBy(settings.key));

describe("permisos", () => {
  it("el cajero recibe 403 sin efectos; sin sesión 401", async () => {
    const before = await snapshot();
    expect(await runSaveSettings(cashier(), { iva_bps: "0" })).toMatchObject({ ok: false, kind: "no_autorizado", status: 403 });
    expect(await runSaveSettings({ db, role: null, userId: null }, { iva_bps: "0" })).toMatchObject({ ok: false, status: 401 });
    expect(await runSaveSettings({ db, role: "admin", userId: null }, { iva_bps: "0" })).toMatchObject({ ok: false, status: 401 });
    expect(await snapshot()).toBe(before);
  });

  it("el cajero no puede subir su propio tope de descuento", async () => {
    const before = await snapshot();
    expect(await runSaveSettings(cashier(), { discount_max_bps: "100" })).toMatchObject({ ok: false, status: 403 });
    expect(await runSaveSettings({ db, role: null, userId: null }, { discount_max_bps: "100" })).toMatchObject({ ok: false, status: 401 });
    expect(await snapshot()).toBe(before);
  });
});

describe("administrador", () => {
  it("guarda y devuelve los valores", async () => {
    const r = await runSaveSettings(admin(), { iva_bps: "12", business_name: "Nueva" });
    expect(r).toMatchObject({ ok: true, values: { iva_bps: "12", business_name: "Nueva" } });
  });

  it("guarda el tope de descuento y valida por campo", async () => {
    expect(await runSaveSettings(admin(), { discount_max_bps: "15" })).toMatchObject({ ok: true, values: { discount_max_bps: "15" } });
    const r = await runSaveSettings(admin(), { discount_max_bps: "150" });
    if (r.ok || r.kind !== "validacion") throw new Error("esperaba validación");
    expect(Object.keys(r.fieldErrors)).toEqual(["discount_max_bps"]);
  });

  it("devuelve errores por campo sin lanzar y sin guardar nada", async () => {
    const before = await snapshot();
    const r = await runSaveSettings(admin(), { iva_bps: "99", business_name: "Ok", email: "mal" });
    expect(r).toMatchObject({ ok: false, kind: "validacion" });
    if (r.ok || r.kind !== "validacion") throw new Error("esperaba validación");
    expect(Object.keys(r.fieldErrors).sort()).toEqual(["email", "iva_bps"]);
    expect(await snapshot()).toBe(before);
  });

  it("usuario de sesión inexistente o parche inválido → validación", async () => {
    expect(await runSaveSettings({ db, role: "admin", userId: "fantasma" }, { iva_bps: "10" })).toMatchObject({ ok: false, kind: "validacion" });
    expect(await runSaveSettings(admin(), "texto")).toMatchObject({ ok: false, kind: "validacion" });
  });
});
