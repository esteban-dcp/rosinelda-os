import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";

// Local: file:./local.db — Producción: Turso (TURSO_DATABASE_URL / TURSO_AUTH_TOKEN).
// No carga .env.local: Next ya lo hace; los scripts lo cargan por su cuenta (scripts/env.ts).
export const client = createClient({
  url: process.env.TURSO_DATABASE_URL || "file:./local.db",
  authToken: process.env.TURSO_AUTH_TOKEN || undefined,
});

export const db = drizzle(client, { schema });
