import "./env";
import { migrate } from "drizzle-orm/libsql/migrator";
import { client, db } from "../src/lib/db/client";

async function main() {
  await migrate(db, { migrationsFolder: "./drizzle" });
  console.log("Migraciones aplicadas.");
  client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
