import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { categories, products } from "@/lib/db/schema";
import { getPosCatalog } from "@/lib/services/pos-catalog";
import { queryMenu } from "@/lib/services/public-site";
import { createTestDb, IDS, resetFixtures } from "@/lib/services/test-fixtures";
import {
  runCreateCategory,
  runCreateProduct,
  runRenameCategory,
  runSetProductActive,
  runUpdateProduct,
} from "./catalog-core";

let db: Db;
let cleanup: () => void;
beforeAll(async () => {
  const t = await createTestDb();
  db = t.db;
  cleanup = t.cleanup;
});
afterAll(() => cleanup());
beforeEach(() => resetFixtures(db));

const admin = () => ({ db, role: "admin" as const });
const cashier = () => ({ db, role: "cajero" as const });
const input = { name: "Sundae", description: "", categoryId: IDS.catHelados, priceCents: 450, imageUrl: null, active: true };
const snapshot = async () => JSON.stringify([await db.select().from(products), await db.select().from(categories)]);
const posIds = async () => (await getPosCatalog({ db })).categories.flatMap((c) => c.products.map((p) => p.id));
const posPrice = async (id: string) =>
  (await getPosCatalog({ db })).categories.flatMap((c) => c.products).find((p) => p.id === id)?.priceCents;

describe("permisos", () => {
  it("el cajero recibe 403 en todo y no cambia nada en la BD", async () => {
    const before = await snapshot();
    const results = [
      await runCreateProduct(cashier(), input),
      await runUpdateProduct(cashier(), IDS.cono, { ...input, name: "Cono", priceCents: 1 }),
      await runUpdateProduct(cashier(), IDS.cono, { ...input, name: "Cono renombrado", priceCents: 200 }),
      await runSetProductActive(cashier(), IDS.cono, false),
      await runCreateCategory(cashier(), { name: "Nueva" }),
      await runRenameCategory(cashier(), IDS.catOtros, "Otra"),
    ];
    for (const r of results) expect(r).toMatchObject({ ok: false, kind: "no_autorizado", status: 403 });
    expect(await snapshot()).toBe(before);
  });

  it("sin sesión recibe 401 y sin efectos", async () => {
    const before = await snapshot();
    expect(await runSetProductActive({ db, role: null }, IDS.cono, false)).toMatchObject({ ok: false, status: 401 });
    expect(await snapshot()).toBe(before);
  });
});

describe("admin y visibilidad inmediata", () => {
  it("crea, edita el precio y desactiva; POS y sitio público lo reflejan al instante", async () => {
    const created = await runCreateProduct(admin(), input);
    expect(created).toMatchObject({ ok: true });
    const [sundae] = await db.select().from(products).where(eq(products.name, "Sundae"));
    expect(await posPrice(sundae.id)).toBe(450);

    expect(await runUpdateProduct(admin(), sundae.id, { ...input, priceCents: 600 })).toMatchObject({ ok: true });
    expect(await posPrice(sundae.id)).toBe(600);
    expect((await queryMenu(db)).flatMap((c) => c.products).find((p) => p.id === sundae.id)?.priceCents).toBe(600);

    expect(await runSetProductActive(admin(), sundae.id, false)).toMatchObject({ ok: true });
    expect(await posIds()).not.toContain(sundae.id);
    expect((await queryMenu(db)).flatMap((c) => c.products).map((p) => p.id)).not.toContain(sundae.id);

    expect(await runSetProductActive(admin(), sundae.id, true)).toMatchObject({ ok: true });
    expect(await posIds()).toContain(sundae.id);
  });

  it("errores de validación vuelven tipados, sin lanzar", async () => {
    expect(await runCreateProduct(admin(), { ...input, priceCents: -5 })).toMatchObject({ ok: false, kind: "validacion", code: "DATOS_INVALIDOS" });
    expect(await runCreateProduct(admin(), { ...input, name: "cono" })).toMatchObject({ ok: false, kind: "validacion", code: "NOMBRE_DUPLICADO" });
    expect(await runUpdateProduct(admin(), 42, input)).toMatchObject({ ok: false, kind: "validacion" });
    expect(await runCreateCategory(admin(), { name: "Salsas", kind: "topping" })).toMatchObject({ ok: true });
    expect(await runRenameCategory(admin(), IDS.catOtros, "Helados")).toMatchObject({ ok: false, code: "NOMBRE_DUPLICADO" });
  });
});
