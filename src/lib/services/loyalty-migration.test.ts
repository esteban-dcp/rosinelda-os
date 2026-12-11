/** Migración 0004 (fidelidad): aditiva; conserva ventas y clientes existentes (esquema 0003) y crea la tabla con sus restricciones. */
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "@/lib/db/client";

const dir = mkdtempSync(join(tmpdir(), "rosinelda-mig4-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("migración 0004 (fidelidad)", () => {
  it("0003 -> 0004 conserva los datos y es solo CREATE TABLE/INDEX", async () => {
    const sqlText = readFileSync(join("./drizzle", "0004_loyalty_points.sql"), "utf8");
    const statements = sqlText.split("--> statement-breakpoint").map((x) => x.trim());
    expect(statements.map((x) => /^CREATE (?:UNIQUE )?(?:TABLE|INDEX)/.exec(x)?.[0])).toEqual(["CREATE TABLE", "CREATE UNIQUE INDEX", "CREATE INDEX"]);

    // Carpeta recortada a 0000-0003 (el estado actual de producción).
    const old = join(dir, "old");
    mkdirSync(join(old, "meta"), { recursive: true });
    const journal = JSON.parse(readFileSync("./drizzle/meta/_journal.json", "utf8"));
    const upTo3 = { ...journal, entries: journal.entries.filter((e: { idx: number }) => e.idx <= 3) };
    writeFileSync(join(old, "meta", "_journal.json"), JSON.stringify(upTo3));
    for (const e of upTo3.entries) cpSync(`./drizzle/${e.tag}.sql`, join(old, `${e.tag}.sql`));

    const { db, client } = createDb(`file:${join(dir, "m.db")}`);
    await migrate(db, { migrationsFolder: old });
    await client.execute("INSERT INTO users (id,email,name,password_hash,role) VALUES ('u','a@b.c','U','x','admin')");
    await client.execute("INSERT INTO customers (id,doc_type,doc_number,name) VALUES ('c','cedula','1','C')");
    await client.execute("INSERT INTO categories (id,name,kind) VALUES ('k','Conos','cono')");
    await client.execute("INSERT INTO products (id,category_id,name,price_cents) VALUES ('p','k','Cono',200)");
    await client.execute(
      "INSERT INTO sales (id,cashier_id,customer_id,status,subtotal_cents,discount_cents,tax_cents,total_cents,iva_bps,created_at) VALUES ('s1','u','c','completada',200,0,30,230,1500,1700000000000),('s2','u','c','anulada',200,0,30,230,1500,1700000001000)",
    );
    await client.execute("INSERT INTO settings (key,value) VALUES ('iva_bps','1500')");

    await migrate(db, { migrationsFolder: "./drizzle" }); // aplica solo 0004
    const sales = (await client.execute("SELECT id, status, total_cents AS t, fulfillment_status AS f FROM sales ORDER BY id")).rows;
    expect(sales.map((r) => [r.id, r.status, r.t, r.f])).toEqual([["s1", "completada", 230, "entregada"], ["s2", "anulada", 230, "entregada"]]);
    expect((await client.execute("SELECT count(*) AS n FROM customers")).rows[0].n).toBe(1);
    expect((await client.execute("SELECT value FROM settings WHERE key='iva_bps'")).rows[0].value).toBe("1500");

    // Tabla nueva, vacía, con índices y restricciones.
    expect((await client.execute("SELECT count(*) AS n FROM loyalty_redemptions")).rows[0].n).toBe(0);
    const idx = (await client.execute("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='loyalty_redemptions' ORDER BY name")).rows.map((r) => r.name);
    expect(idx).toContain("loyalty_redemptions_customer_idx");
    expect(idx).toContain("loyalty_redemptions_sale_id_unique");
    await client.execute("INSERT INTO loyalty_redemptions (id,customer_id,sale_id,product_id,discount_cents) VALUES ('r1','c','s1','p',200)");
    await expect(client.execute("INSERT INTO loyalty_redemptions (id,customer_id,sale_id,product_id,discount_cents) VALUES ('r2','c','s1','p',100)")).rejects.toThrow(); // sale_id UNIQUE
    await expect(client.execute("INSERT INTO loyalty_redemptions (id,customer_id,sale_id,product_id,discount_cents) VALUES ('r3','c','s2','p',-1)")).rejects.toThrow(); // CHECK >= 0
    client.close();
  });
});
