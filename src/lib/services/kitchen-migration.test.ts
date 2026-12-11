/** Migración 0003: las ventas existentes (hechas con el esquema 0001) quedan 'entregada' y las nuevas tienen el CHECK. */
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "@/lib/db/client";

const dir = mkdtempSync(join(tmpdir(), "rosinelda-mig-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("migración 0003 (cocina)", () => {
  it("conserva las ventas existentes como 'entregada' y es aditiva", async () => {
    // Carpeta de migraciones recortada a 0000-0001 (el estado anterior de producción).
    const old = join(dir, "old");
    mkdirSync(join(old, "meta"), { recursive: true });
    const journal = JSON.parse(readFileSync("./drizzle/meta/_journal.json", "utf8"));
    const upTo1 = { ...journal, entries: journal.entries.filter((e: { idx: number }) => e.idx <= 1) };
    writeFileSync(join(old, "meta", "_journal.json"), JSON.stringify(upTo1));
    for (const e of upTo1.entries) cpSync(`./drizzle/${e.tag}.sql`, join(old, `${e.tag}.sql`));

    const { db, client } = createDb(`file:${join(dir, "m.db")}`);
    await migrate(db, { migrationsFolder: old });
    await client.execute("INSERT INTO users (id,email,name,password_hash,role) VALUES ('u','a@b.c','U','x','admin')");
    await client.execute("INSERT INTO customers (id,doc_type,doc_number,name) VALUES ('c','cedula','1','C')");
    await client.execute(
      "INSERT INTO sales (id,cashier_id,customer_id,status,subtotal_cents,discount_cents,tax_cents,total_cents,iva_bps,created_at) VALUES ('s1','u','c','completada',100,0,15,115,1500,1700000000000),('s2','u','c','anulada',100,0,15,115,1500,1700000001000)",
    );

    await migrate(db, { migrationsFolder: "./drizzle" }); // aplica 0002 y 0003
    const rows = (await client.execute("SELECT id, fulfillment_status AS f, fulfillment_updated_at AS u FROM sales ORDER BY id")).rows;
    expect(rows.map((r) => [r.id, r.f, r.u])).toEqual([["s1", "entregada", null], ["s2", "entregada", null]]);

    const idx = (await client.execute("SELECT name FROM sqlite_master WHERE type='index' AND name='sales_fulfillment_idx'")).rows;
    expect(idx).toHaveLength(1);
    await expect(client.execute("UPDATE sales SET fulfillment_status='otro' WHERE id='s1'")).rejects.toThrow();
    await client.execute("UPDATE sales SET fulfillment_status='lista', fulfillment_updated_at=5 WHERE id='s1'");
    client.close();
  });
});
