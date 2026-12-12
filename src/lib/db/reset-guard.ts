/** Guardia de `pnpm db:seed --reset`: borra TODO, así que contra una BD remota exige `--allow-remote`. */
export type ResetCheck = { ok: true } | { ok: false; message: string };

export function checkResetAllowed(dbUrl: string | undefined, allowRemote: boolean): ResetCheck {
  const url = (dbUrl ?? "").trim();
  // Sin URL el cliente usa file:./local.db (local).
  if (url === "" || url.startsWith("file:") || allowRemote) return { ok: true };
  return {
    ok: false,
    message:
      "--reset borra TODOS los datos y TURSO_DATABASE_URL apunta a una base remota. " +
      "Si es lo que quiere, repita el comando con --allow-remote.",
  };
}
