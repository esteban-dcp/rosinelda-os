import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";

/** Crea una conexión Drizzle + libSQL (los tests usan `file:` temporales). */
export function createDb(url: string, authToken?: string) {
  const client = createClient({ url, authToken: authToken || undefined });
  const db = drizzle(client, { schema });
  return { db, client };
}

export type Db = ReturnType<typeof createDb>["db"];

// Local: file:./local.db — Producción: Turso (TURSO_DATABASE_URL / TURSO_AUTH_TOKEN).
// No carga .env.local: Next ya lo hace; los scripts lo cargan por su cuenta (scripts/env.ts).
export const { db, client } = createDb(
  process.env.TURSO_DATABASE_URL || "file:./local.db",
  process.env.TURSO_AUTH_TOKEN,
);
