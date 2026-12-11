import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { sales, settings } from "@/lib/db/schema";
import { createSale } from "./sales";
import { getSettingsForm, SETTINGS_DEFAULTS, SettingsValidationError, updateSettings } from "./settings";
import { createTestDb, IDS, resetFixtures } from "./test-fixtures";

let db: Db;
let cleanup: () => void;
beforeAll(async () => {
  const t = await createTestDb();
  db = t.db;
  cleanup = t.cleanup;
});
afterAll(() => cleanup());
beforeEach(() => resetFixtures(db));

const deps = () => ({ db, now: () => new Date("2026-06-01T12:00:00Z").getTime() });
const save = (patch: unknown) => updateSettings(deps(), patch, IDS.admin);
const raw = async () => JSON.stringify(await db.select().from(settings).orderBy(settings.key));

async function fieldErrors(patch: unknown): Promise<Partial<Record<string, string>>> {
  const before = await raw();
  try {
    await save(patch);
  } catch (e) {
    expect(e).toBeInstanceOf(SettingsValidationError);
    expect(await raw()).toBe(before);
    return (e as SettingsValidationError).fieldErrors;
  }
  throw new Error("debía fallar");
}

describe("getSettingsForm", () => {
  it("lee valores actuales y completa con defaults seguros", async () => {
    const f = await getSettingsForm(deps());
    expect(f).toEqual({ ...SETTINGS_DEFAULTS, iva_bps: "15", card_reject_last4: "0000", invoice_establishment: "001", invoice_point: "001" });
  });

  it("IVA inválido guardado → default; decimales se muestran en %", async () => {
    await db.update(settings).set({ value: "abc" }).where(eq(settings.key, "iva_bps"));
    expect((await getSettingsForm(deps())).iva_bps).toBe("15");
    await db.update(settings).set({ value: "1250" }).where(eq(settings.key, "iva_bps"));
    expect((await getSettingsForm(deps())).iva_bps).toBe("12,5");
  });
});

describe("discount_max_bps (tope de descuento del cajero)", () => {
  const stored = async () => (await db.select().from(settings).where(eq(settings.key, "discount_max_bps")))[0]?.value;

  it("se edita en % y se guarda en bps; se muestra sin ceros sobrantes", async () => {
    expect((await getSettingsForm(deps())).discount_max_bps).toBe("10");
    expect((await save({ discount_max_bps: "7,5" })).discount_max_bps).toBe("7,5");
    expect(await stored()).toBe("750");
    await save({ discount_max_bps: "0" });
    expect(await stored()).toBe("0");
    await save({ discount_max_bps: "100" });
    expect(await stored()).toBe("10000");
    await save({ discount_max_bps: "12.25" });
    expect(await stored()).toBe("1225");
    expect((await getSettingsForm(deps())).discount_max_bps).toBe("12,25");
  });

  it("valida 0 a 100 con hasta 2 decimales y no guarda nada si falla", async () => {
    for (const bad of ["100,01", "101", "-1", "abc", "", "5,555", "1e2"]) {
      const e = await fieldErrors({ discount_max_bps: bad });
      expect(e.discount_max_bps, bad).toBeTruthy();
    }
    expect(await stored()).toBe("1000");
  });

  it("un valor guardado inválido se muestra como el default", async () => {
    await db.update(settings).set({ value: "99999" }).where(eq(settings.key, "discount_max_bps"));
    expect((await getSettingsForm(deps())).discount_max_bps).toBe("10");
  });
});

describe("updateSettings", () => {
  it("guarda un parche válido (IVA en % → bps) y devuelve el formulario", async () => {
    const f = await save({
      iva_bps: "12,5",
      business_name: " Mi Heladería ",
      business_legal_name: "Mi Heladería S.A.",
      business_ruc: "1790000000001",
      email: "hola@ejemplo.ec",
      instagram: "rosinelda_ec",
      facebook: "rosineldaec",
      hours: "L–D 9:00–19:00",
      since: 1990,
      invoice_establishment: "002",
      invoice_point: "010",
      card_reject_last4: "0000, 1111",
      phone: "(06) 264-0108",
      address: "Ibarra",
    });
    const [iva] = await db.select().from(settings).where(eq(settings.key, "iva_bps"));
    expect(iva.value).toBe("1250");
    expect(f).toMatchObject({ iva_bps: "12,5", business_name: "Mi Heladería", since: "1990", card_reject_last4: "0000,1111" });
  });

  it("acepta IVA 0 y 30 y entero o con punto", async () => {
    expect((await save({ iva_bps: "0" })).iva_bps).toBe("0");
    expect((await save({ iva_bps: 30 })).iva_bps).toBe("30");
    expect((await save({ iva_bps: "15.25" })).iva_bps).toBe("15,25");
  });

  it("permite vaciar campos opcionales", async () => {
    await save({ address: "X", instagram: "abc" });
    expect(await save({ address: "", instagram: "" })).toMatchObject({ address: "", instagram: "" });
  });

  const invalid: [string, string, unknown][] = [
    ["iva_bps", "negativo", "-1"],
    ["iva_bps", "mayor a 30", "30,01"],
    ["iva_bps", "31", "31"],
    ["iva_bps", "3 decimales", "15,123"],
    ["iva_bps", "texto", "quince"],
    ["iva_bps", "vacío", ""],
    ["business_name", "vacío", "  "],
    ["business_name", "largo", "x".repeat(81)],
    ["business_legal_name", "vacío", ""],
    ["business_ruc", "12 dígitos", "179000000000"],
    ["business_ruc", "letras", "17900000000AB"],
    ["email", "inválido", "no-es-correo"],
    ["instagram", "con @", "@rosinelda"],
    ["instagram", "URL", "https://instagram.com/rosinelda"],
    ["facebook", "URL", "https://facebook.com/rosinelda"],
    ["facebook", "con @", "@rosinelda"],
    ["hours", "largo", "x".repeat(61)],
    ["since", "1899", "1899"],
    ["since", "futuro", "2027"],
    ["since", "texto", "mil"],
    ["invoice_establishment", "2 dígitos", "01"],
    ["invoice_establishment", "4 dígitos", "0001"],
    ["invoice_point", "letras", "00a"],
    ["card_reject_last4", "vacío", ""],
    ["card_reject_last4", "3 dígitos", "000"],
    ["card_reject_last4", "duplicados", "0000, 0000"],
    ["card_reject_last4", "coma sobrante", "0000,"],
    ["phone", "letras", "llamar"],
  ];
  it.each(invalid)("rechaza %s (%s)", async (key, _caso, value) => {
    const errs = await fieldErrors({ [key]: value });
    expect(Object.keys(errs)).toEqual([key]);
  });

  it("rechaza claves desconocidas", async () => {
    expect(await fieldErrors({ otra_clave: "x" })).toEqual({ otra_clave: "Ajuste desconocido." });
    expect(await fieldErrors({ iva_bps: "10", admin_password: "x" })).toHaveProperty("admin_password");
  });

  it("rechaza parches vacíos o mal formados", async () => {
    await expect(save({})).rejects.toMatchObject({ code: "DATOS_INVALIDOS" });
    await expect(save(null)).rejects.toMatchObject({ code: "DATOS_INVALIDOS" });
    await expect(save([])).rejects.toMatchObject({ code: "DATOS_INVALIDOS" });
  });

  it("atomicidad: si una clave falla no se guarda ninguna", async () => {
    const errs = await fieldErrors({ iva_bps: "10", business_name: "Nuevo", email: "mal" });
    expect(Object.keys(errs)).toEqual(["email"]);
    const f = await getSettingsForm(deps());
    expect(f.iva_bps).toBe("15");
    expect(f.business_name).toBe(SETTINGS_DEFAULTS.business_name);
  });

  it("solo un administrador activo puede guardar", async () => {
    const before = await raw();
    await expect(updateSettings(deps(), { iva_bps: "10" }, IDS.cashier)).rejects.toMatchObject({ code: "USUARIO_INVALIDO" });
    await expect(updateSettings(deps(), { iva_bps: "10" }, "nadie")).rejects.toMatchObject({ code: "USUARIO_INVALIDO" });
    expect(await raw()).toBe(before);
  });

  it("cambiar el IVA afecta ventas nuevas pero NO las ya hechas", async () => {
    const sell = () =>
      createSale(deps(), {
        cashierId: IDS.cashier,
        lines: [{ productId: IDS.agua, qty: 1 }],
        payment: { method: "efectivo", receivedCents: 1000 },
      });
    const first = await sell();
    expect(first.ok).toBe(true);
    await save({ iva_bps: "10" });
    const second = await sell();
    expect(second.ok).toBe(true);
    const rows = await db.select().from(sales).orderBy(sales.createdAt);
    expect(rows.map((s) => s.ivaBps).sort()).toEqual([1000, 1500]);
    const byBps = Object.fromEntries(rows.map((s) => [s.ivaBps, s.totalCents]));
    expect(byBps[1500]).toBe(115);
    expect(byBps[1000]).toBe(110);
  });
});

describe("fidelidad (loyalty_enabled, loyalty_every, loyalty_reward_cap_cents)", () => {
  const stored = async (key: string) => (await db.select().from(settings).where(eq(settings.key, key)))[0]?.value;

  it("defaults del formulario: activado, 10 compras, tope 4,50", async () => {
    expect(await getSettingsForm(deps())).toMatchObject({ loyalty_enabled: "1", loyalty_every: "10", loyalty_reward_cap_cents: "4,50" });
  });

  it("guarda el tope en centavos (el formulario lo edita en dólares) y lo devuelve en dólares", async () => {
    const f = await save({ loyalty_reward_cap_cents: "3,25", loyalty_every: "8", loyalty_enabled: "0" });
    expect(f).toMatchObject({ loyalty_reward_cap_cents: "3,25", loyalty_every: "8", loyalty_enabled: "0" });
    expect(await stored("loyalty_reward_cap_cents")).toBe("325");
    expect(await stored("loyalty_every")).toBe("8");
    expect(await stored("loyalty_enabled")).toBe("0");
    expect((await save({ loyalty_reward_cap_cents: "4.5" })).loyalty_reward_cap_cents).toBe("4,50");
    expect(await stored("loyalty_reward_cap_cents")).toBe("450");
    expect((await save({ loyalty_reward_cap_cents: "0" })).loyalty_reward_cap_cents).toBe("0,00");
    expect(await stored("loyalty_reward_cap_cents")).toBe("0");
    expect(await stored("loyalty_enabled")).toBe("0");
    await save({ loyalty_enabled: "1" });
    expect(await stored("loyalty_enabled")).toBe("1");
  });

  it("loyalty_every: entero de 2 a 50", async () => {
    for (const ok of ["2", "10", "50", " 7 ", "07"]) await save({ loyalty_every: ok });
    expect(await stored("loyalty_every")).toBe("7");
    for (const bad of ["1", "0", "51", "100", "abc", "10.5", "-3", ""]) {
      expect(Object.keys(await fieldErrors({ loyalty_every: bad }))).toEqual(["loyalty_every"]);
    }
  });

  it("loyalty_reward_cap_cents: dólares >= 0 con hasta 2 decimales", async () => {
    for (const bad of ["-1", "4,555", "abc", "", "10000", "1,2,3"]) {
      expect(Object.keys(await fieldErrors({ loyalty_reward_cap_cents: bad }))).toEqual(["loyalty_reward_cap_cents"]);
    }
    await save({ loyalty_reward_cap_cents: "9999,99" });
    expect(await stored("loyalty_reward_cap_cents")).toBe("999999");
  });

  it("loyalty_enabled solo admite 1 o 0", async () => {
    for (const bad of ["si", "true", "2", ""]) {
      expect(Object.keys(await fieldErrors({ loyalty_enabled: bad }))).toEqual(["loyalty_enabled"]);
    }
  });

  it("un campo inválido no guarda nada del parche (todo o nada)", async () => {
    const errs = await fieldErrors({ loyalty_every: "20", loyalty_reward_cap_cents: "-3", business_name: "Otra" });
    expect(Object.keys(errs)).toEqual(["loyalty_reward_cap_cents"]);
    expect(await stored("loyalty_every")).toBeUndefined();
  });

  it("valores corruptos guardados caen al defecto al mostrar", async () => {
    await db.insert(settings).values([{ key: "loyalty_every", value: "x" }, { key: "loyalty_reward_cap_cents", value: "-4" }, { key: "loyalty_enabled", value: "quizá" }]);
    expect(await getSettingsForm(deps())).toMatchObject({ loyalty_enabled: "1", loyalty_every: "10", loyalty_reward_cap_cents: "4,50" });
  });
});
