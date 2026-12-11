/** Núcleo de las server actions de promociones: permisos + servicio, sin dependencias de Next (probable con BD temporal). */
import { can, type Role } from "@/lib/auth/permissions";
import type { Db } from "@/lib/db/client";
import { DomainError } from "@/lib/domain/errors";
import { createPromotion, deletePromotion, setPromotionActive, updatePromotion } from "@/lib/services/promotions";

export type PromoDeps = { db: Db; role: Role | null | undefined };

export type PromoResult =
  | { ok: true; message: string }
  | { ok: false; kind: "no_autorizado"; status: 401 | 403; message: string }
  | { ok: false; kind: "validacion"; code: string; message: string }
  | { ok: false; kind: "error"; message: string };

/** Autorización real en servidor: todo cambio exige 'promo:edit'. */
async function guarded(deps: PromoDeps, fn: () => Promise<string>): Promise<PromoResult> {
  if (!deps.role) {
    return { ok: false, kind: "no_autorizado", status: 401, message: "Su sesión no es válida. Inicie sesión de nuevo." };
  }
  if (!can(deps.role, "promo:edit")) {
    return { ok: false, kind: "no_autorizado", status: 403, message: "No tiene permiso para esta acción (promo:edit)." };
  }
  try {
    return { ok: true, message: await fn() };
  } catch (e) {
    if (e instanceof DomainError) return { ok: false, kind: "validacion", code: e.code, message: e.message };
    console.error("promociones falló", e instanceof Error ? e.message : "error");
    return { ok: false, kind: "error", message: "No se pudo guardar el cambio. Intente de nuevo." };
  }
}

const needId = (id: unknown): string => {
  if (typeof id !== "string" || !id) throw new DomainError("DATOS_INVALIDOS", "Promoción inválida.");
  return id;
};

export function runCreatePromotion(deps: PromoDeps, raw: unknown) {
  return guarded(deps, async () => `La promoción "${(await createPromotion(deps, raw)).name}" se creó.`);
}

export function runUpdatePromotion(deps: PromoDeps, id: unknown, raw: unknown) {
  return guarded(deps, async () => `La promoción "${(await updatePromotion(deps, needId(id), raw)).name}" se actualizó.`);
}

export function runSetPromotionActive(deps: PromoDeps, id: unknown, active: unknown) {
  return guarded(deps, async () => {
    if (typeof active !== "boolean") throw new DomainError("DATOS_INVALIDOS", "Datos inválidos.");
    const p = await setPromotionActive(deps, needId(id), active);
    return `"${p.name}" quedó ${p.active ? "activa" : "inactiva"}.`;
  });
}

export function runDeletePromotion(deps: PromoDeps, id: unknown) {
  return guarded(deps, async () => `La promoción "${(await deletePromotion(deps, needId(id))).name}" se eliminó.`);
}
