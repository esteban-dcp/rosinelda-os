/** Núcleo de la server action de ajustes: permisos + servicio, sin dependencias de Next (probable con BD temporal). */
import { can, type Role } from "@/lib/auth/permissions";
import type { Db } from "@/lib/db/client";
import { DomainError } from "@/lib/domain/errors";
import { SettingsValidationError, updateSettings, type SettingsForm } from "@/lib/services/settings";

export type AjustesDeps = { db: Db; role: Role | null | undefined; userId: string | null | undefined };

export type AjustesResult =
  | { ok: true; message: string; values: SettingsForm }
  | { ok: false; kind: "no_autorizado"; status: 401 | 403; message: string }
  | { ok: false; kind: "validacion"; message: string; fieldErrors: Partial<Record<string, string>> }
  | { ok: false; kind: "error"; message: string };

/** Autorización real en servidor: guardar exige 'settings:edit' (solo administrador). */
export async function runSaveSettings(deps: AjustesDeps, patch: unknown): Promise<AjustesResult> {
  if (!deps.role || !deps.userId) {
    return { ok: false, kind: "no_autorizado", status: 401, message: "Su sesión no es válida. Inicie sesión de nuevo." };
  }
  if (!can(deps.role, "settings:edit")) {
    return { ok: false, kind: "no_autorizado", status: 403, message: "No tiene permiso para esta acción (settings:edit)." };
  }
  try {
    const values = await updateSettings({ db: deps.db }, patch, deps.userId);
    return { ok: true, message: "Los ajustes se guardaron.", values };
  } catch (e) {
    if (e instanceof SettingsValidationError) {
      return { ok: false, kind: "validacion", message: e.message, fieldErrors: e.fieldErrors };
    }
    if (e instanceof DomainError) return { ok: false, kind: "validacion", message: e.message, fieldErrors: {} };
    console.error("ajustes falló", e instanceof Error ? e.message : "error");
    return { ok: false, kind: "error", message: "No se pudieron guardar los ajustes. Intente de nuevo." };
  }
}
