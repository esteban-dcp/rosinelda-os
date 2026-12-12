import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { createSale } from "@/lib/services/sales";
import { createTestDb, IDS, resetFixtures } from "@/lib/services/test-fixtures";
import { createRateLimiter, createTurnosHandler } from "./turnos-response";

let db: Db;
let cleanup: () => void;
beforeAll(async () => {
  const x = await createTestDb();
  db = x.db;
  cleanup = x.cleanup;
});
afterAll(() => cleanup());
beforeEach(async () => {
  await resetFixtures(db);
});

const T0 = 1_700_000_000_000;
const req = (ip = "1.2.3.4") => new Request("http://x/api/public/turnos", { headers: { "x-forwarded-for": ip } });
async function sell() {
  const r = await createSale({ db, now: () => T0 }, { cashierId: IDS.cashier, customerId: IDS.cliente, lines: [{ productId: IDS.agua, qty: 1 }], payment: { method: "efectivo", receivedCents: 1000 } });
  if (!r.ok) throw new Error("debía aprobarse");
  return r;
}

describe("createRateLimiter", () => {
  it("permite hasta el máximo por ventana y bloquea con segundos de espera; la ventana se reinicia", () => {
    const lim = createRateLimiter(3, 60_000);
    expect([0, 1, 2].map((i) => lim("a", T0 + i))).toEqual([0, 0, 0]);
    expect(lim("a", T0 + 10_000)).toBe(50);
    expect(lim("b", T0 + 10_000)).toBe(0); // otra IP no se ve afectada
    expect(lim("a", T0 + 60_000)).toBe(0);
  });
});

describe("GET /api/public/turnos", () => {
  it("200 JSON {preparando, listos, actualizado} con Cache-Control: no-store y solo números", async () => {
    const s = await sell();
    const res = await createTurnosHandler({ db, now: () => T0 + 1000 })(req());
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = await res.json();
    expect(body).toEqual({
      preparando: [{ numero: s.invoice.number, etiqueta: `#${s.invoice.number}`, creado: T0 }],
      listos: [],
      actualizado: T0 + 1000,
    });
    expect(JSON.stringify(body)).not.toMatch(/Cliente|1000000001|Agua/);
  });

  it("429 con Retry-After al superar el límite por IP (otra IP sigue bien)", async () => {
    const h = createTurnosHandler({ db, now: () => T0, max: 2 });
    expect((await h(req())).status).toBe(200);
    expect((await h(req())).status).toBe(200);
    const blocked = await h(req());
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).toBe("60");
    expect(blocked.headers.get("Cache-Control")).toBe("no-store");
    expect((await h(req("9.9.9.9"))).status).toBe(200);
  });

  it("caché de 2 s: lecturas seguidas comparten resultado y luego se refresca", async () => {
    let t = T0;
    const h = createTurnosHandler({ db, now: () => t });
    expect((await (await h(req())).json()).preparando).toHaveLength(0);
    await sell();
    t += 1000;
    expect((await (await h(req())).json()).preparando).toHaveLength(0); // aún cacheado
    t += 1500;
    expect((await (await h(req())).json()).preparando).toHaveLength(1);
  });
});
