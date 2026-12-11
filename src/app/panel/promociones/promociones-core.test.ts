import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { promotions } from "@/lib/db/schema";
import { listPromotions } from "@/lib/services/promotions";
import { queryLivePromotions } from "@/lib/services/public-site";
import { createTestDb, IDS, resetFixtures } from "@/lib/services/test-fixtures";
import { runCreatePromotion, runDeletePromotion, runSetPromotionActive, runUpdatePromotion } from "./promociones-core";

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
const input = {
  name: "Cono feliz",
  description: "",
  kind: "percent",
  value: 20,
  scope: "product",
  productId: IDS.cono,
  active: true,
  showOnSite: true,
};
const snapshot = async () => JSON.stringify(await db.select().from(promotions));

describe("permisos", () => {
  it("el cajero recibe 403 y no cambia nada; sin sesión 401", async () => {
    const seeded = await runCreatePromotion(admin(), input);
    expect(seeded.ok).toBe(true);
    const [p] = await listPromotions({ db });
    const before = await snapshot();
    const results = [
      await runCreatePromotion(cashier(), input),
      await runUpdatePromotion(cashier(), p.id, { ...input, name: "Hack" }),
      await runSetPromotionActive(cashier(), p.id, false),
      await runDeletePromotion(cashier(), p.id),
    ];
    for (const r of results) expect(r).toMatchObject({ ok: false, kind: "no_autorizado", status: 403 });
    expect(await snapshot()).toBe(before);
    expect(await runCreatePromotion({ db, role: null }, input)).toMatchObject({ ok: false, status: 401 });
    expect(await snapshot()).toBe(before);
  });
});

describe("administrador", () => {
  it("crea, edita, desactiva y elimina; el sitio lo refleja", async () => {
    expect(await runCreatePromotion(admin(), input)).toMatchObject({ ok: true });
    const [p] = await listPromotions({ db });
    expect(await queryLivePromotions(db)).toHaveLength(1);
    expect(await runUpdatePromotion(admin(), p.id, { ...input, name: "Nuevo nombre" })).toMatchObject({ ok: true });
    expect((await listPromotions({ db }))[0].name).toBe("Nuevo nombre");
    expect(await runSetPromotionActive(admin(), p.id, false)).toMatchObject({ ok: true });
    expect(await queryLivePromotions(db)).toHaveLength(0);
    expect(await runDeletePromotion(admin(), p.id)).toMatchObject({ ok: true });
    expect(await listPromotions({ db })).toHaveLength(0);
  });

  it("devuelve errores de validación sin lanzar", async () => {
    expect(await runCreatePromotion(admin(), { ...input, value: 500 })).toMatchObject({ ok: false, kind: "validacion", code: "DATOS_INVALIDOS" });
    expect(await runUpdatePromotion(admin(), 42, input)).toMatchObject({ ok: false, kind: "validacion" });
    expect(await runSetPromotionActive(admin(), "x", "si")).toMatchObject({ ok: false, kind: "validacion" });
    expect(await runDeletePromotion(admin(), "nope")).toMatchObject({ ok: false, code: "PROMOCION_NO_ENCONTRADA" });
    expect(await listPromotions({ db })).toHaveLength(0);
  });
});
