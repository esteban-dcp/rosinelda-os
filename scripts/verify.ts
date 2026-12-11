// Verificación de integridad (SOLO LECTURA) contra la BD configurada (.env.local / TURSO_DATABASE_URL).
// Uso: pnpm db:verify  — sale con código 1 si alguna regla falla.
import "./env";

async function main() {
  const { client, db } = await import("../src/lib/db/client");
  const { formatIntegrityReport, runIntegrityChecks } = await import("../src/lib/services/integrity");
  const target = (process.env.TURSO_DATABASE_URL || "file:./local.db").replace(/\/\/.*@/, "//");
  console.log(`Verificando ${target}\n`);
  const report = await runIntegrityChecks({ db });
  console.log(formatIntegrityReport(report));
  client.close();
  process.exitCode = report.ok ? 0 : 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
