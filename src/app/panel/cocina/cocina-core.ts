/** Núcleo de la server action de cocina: permisos + servicio, sin dependencias de Next (probable con BD temporal). */
import { can, type Role } from "@/lib/auth/permissions";
import type { Db } from "@/lib/db/client";
import { DomainError } from "@/lib/domain/errors";
import { advanceFulfillment, isFulfillmentStatus, type FulfillmentStatus } from "@/lib/services/kitchen";

export type KitchenDeps = {
  db: Db;
  now?: () => number;
  /** Usuario de la sesión firmada (nunca del cliente); null = sin sesión. */
  actor: { id: string; role: Role } | null;
};

export type AdvanceActionResult =
  | { ok: true; saleId: string; status: FulfillmentStatus; changed: boolean }
  | { ok: false; kind: "no_autorizado"; status: 401 | 403; message: string }
  | { ok: false; kind: "validacion"; code: string; message: string }
  | { ok: false; kind: "error"; message: string };

/** Autorización real en servidor: avanzar un pedido exige 'kitchen:update'. */
export async function runAdvanceFulfillment(deps: KitchenDeps, raw: unknown): Promise<AdvanceActionResult> {
  const { actor } = deps;
  if (!actor) {
    return { ok: false, kind: "no_autorizado", status: 401, message: "Su sesión no es válida. Inicie sesión de nuevo." };
  }
  if (!can(actor.role, "kitchen:update")) {
    return { ok: false, kind: "no_autorizado", status: 403, message: "No tiene permiso para esta acción (kitchen:update)." };
  }
  const input = (typeof raw === "object" && raw !== null ? raw : {}) as { saleId?: unknown; to?: unknown };
  if (typeof input.saleId !== "string" || !input.saleId || input.saleId.length > 100 || !isFulfillmentStatus(input.to)) {
    return { ok: false, kind: "validacion", code: "DATOS_INVALIDOS", message: "Pedido o estado inválido." };
  }
  try {
    const r = await advanceFulfillment(deps, { saleId: input.saleId, to: input.to }, actor);
    return { ok: true, ...r };
  } catch (e) {
    if (e instanceof DomainError) return { ok: false, kind: "validacion", code: e.code, message: e.message };
    console.error("cocina falló", e instanceof Error ? e.message : "error");
    return { ok: false, kind: "error", message: "No se pudo actualizar el pedido. Intente de nuevo." };
  }
}
