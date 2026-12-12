import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { createCustomer, docTypeFor, findCustomerByDoc } from "./customers";
import { createTestDb, resetFixtures } from "./test-fixtures";

let db: Db;
let cleanup: () => void;

beforeAll(async () => {
  const t = await createTestDb();
  db = t.db;
  cleanup = t.cleanup;
});
afterAll(() => cleanup());
beforeEach(() => resetFixtures(db));

describe("docTypeFor", () => {
  it("10 dígitos cédula, 13 RUC, lo demás inválido", () => {
    expect(docTypeFor("1000000001")).toBe("cedula");
    expect(docTypeFor("1000000002001")).toBe("ruc");
    expect(docTypeFor("12345")).toBeNull();
    expect(docTypeFor("10000000a1")).toBeNull();
    expect(docTypeFor("")).toBeNull();
  });
});

describe("findCustomerByDoc", () => {
  it("encuentra o devuelve null; documento mal formado lanza", async () => {
    expect((await findCustomerByDoc({ db }, "1000000001"))?.name).toBe("Cliente de prueba");
    expect(await findCustomerByDoc({ db }, "1000000009")).toBeNull();
    await expect(findCustomerByDoc({ db }, "abc")).rejects.toMatchObject({ code: "DOCUMENTO_INVALIDO" });
  });
});

describe("createCustomer", () => {
  it("crea con tipo según longitud, normaliza nombre y email opcional", async () => {
    const c = await createCustomer({ db }, { docNumber: " 1000000005 ", name: "  Ana   Pérez ", email: "ana@mail.ec" });
    expect(c).toMatchObject({ docType: "cedula", docNumber: "1000000005", name: "Ana Pérez", email: "ana@mail.ec" });
    const r = await createCustomer({ db }, { docNumber: "1000000006001", name: "Tienda", email: "" });
    expect(r).toMatchObject({ docType: "ruc", email: null });
  });

  it("valida nombre, documento, email y duplicados", async () => {
    await expect(createCustomer({ db }, { docNumber: "1000000005", name: " " })).rejects.toMatchObject({ code: "NOMBRE_REQUERIDO" });
    await expect(createCustomer({ db }, { docNumber: "123", name: "Ana" })).rejects.toMatchObject({ code: "DOCUMENTO_INVALIDO" });
    await expect(createCustomer({ db }, { docNumber: "1000000005", name: "Ana", email: "mal" })).rejects.toMatchObject({ code: "EMAIL_INVALIDO" });
    await expect(createCustomer({ db }, { docNumber: "1000000001", name: "Otro" })).rejects.toMatchObject({ code: "CLIENTE_DUPLICADO" });
  });
});

describe("createCustomer · altas simultáneas", () => {
  it("con el mismo documento queda un solo cliente y el resto recibe CLIENTE_DUPLICADO", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, (_, i) => createCustomer({ db }, { docNumber: "1000000077", name: `Cliente ${i}` })),
    );
    const ok = results.filter((r) => r.status === "fulfilled");
    const dup = results.filter(
      (r) => r.status === "rejected" && (r.reason as { code?: string }).code === "CLIENTE_DUPLICADO",
    );
    expect(ok).toHaveLength(1);
    expect(dup).toHaveLength(5);
    const found = await findCustomerByDoc({ db }, "1000000077");
    expect(found).not.toBeNull();
  });
});
