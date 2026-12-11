/** Núcleo de las server actions del catálogo: permisos + servicio, sin dependencias de Next (probable con BD temporal). */
import { can, type Action, type Role } from "@/lib/auth/permissions";
import type { Db } from "@/lib/db/client";
import { DomainError } from "@/lib/domain/errors";
import {
  createCategory,
  createProduct,
  getProduct,
  renameCategory,
  setProductActive,
  updateProduct,
} from "@/lib/services/catalog";

export type CatalogDeps = { db: Db; role: Role | null | undefined };

export type CatalogResult =
  | { ok: true; message: string }
  | { ok: false; kind: "no_autorizado"; status: 401 | 403; message: string }
  | { ok: false; kind: "validacion"; code: string; message: string }
  | { ok: false; kind: "error"; message: string };

const FORBIDDEN = (a: Action): CatalogResult => ({
  ok: false,
  kind: "no_autorizado",
  status: 403,
  message: `No tiene permiso para esta acción (${a}).`,
});

async function guarded(deps: CatalogDeps, needs: Action[], fn: () => Promise<string>): Promise<CatalogResult> {
  if (!deps.role) {
    return { ok: false, kind: "no_autorizado", status: 401, message: "Su sesión no es válida. Inicie sesión de nuevo." };
  }
  for (const a of needs) if (!can(deps.role, a)) return FORBIDDEN(a);
  try {
    return { ok: true, message: await fn() };
  } catch (e) {
    if (e instanceof DomainError) return { ok: false, kind: "validacion", code: e.code, message: e.message };
    console.error("catálogo falló", e instanceof Error ? e.message : "error");
    return { ok: false, kind: "error", message: "No se pudo guardar el cambio. Intente de nuevo." };
  }
}

const priceOf = (raw: unknown) =>
  typeof raw === "object" && raw !== null ? (raw as { priceCents?: unknown }).priceCents : undefined;

export function runCreateProduct(deps: CatalogDeps, raw: unknown) {
  return guarded(deps, ["catalog:edit", "price:edit"], async () => {
    const p = await createProduct(deps, raw);
    return `"${p.name}" se creó en ${p.categoryName}.`;
  });
}

export async function runUpdateProduct(deps: CatalogDeps, id: unknown, raw: unknown) {
  if (typeof id !== "string" || !id) return guarded(deps, ["catalog:edit"], async () => { throw new DomainError("DATOS_INVALIDOS", "Producto inválido."); });
  // Cambiar el precio exige 'price:edit'; el resto de campos solo 'catalog:edit'.
  const needsPrice = !can(deps.role, "price:edit") && can(deps.role, "catalog:edit");
  if (needsPrice) {
    const current = await getProduct(deps, id).catch(() => null);
    if (!current || priceOf(raw) !== current.priceCents) return FORBIDDEN("price:edit");
  }
  return guarded(deps, ["catalog:edit"], async () => {
    const p = await updateProduct(deps, id, raw);
    return `"${p.name}" se actualizó.`;
  });
}

export function runSetProductActive(deps: CatalogDeps, id: unknown, active: unknown) {
  return guarded(deps, ["catalog:edit"], async () => {
    if (typeof id !== "string" || typeof active !== "boolean") throw new DomainError("DATOS_INVALIDOS", "Datos inválidos.");
    const p = await setProductActive(deps, id, active);
    return `"${p.name}" quedó ${p.active ? "activo" : "inactivo"}.`;
  });
}

export function runCreateCategory(deps: CatalogDeps, raw: unknown) {
  return guarded(deps, ["catalog:edit"], async () => `La categoría "${(await createCategory(deps, raw)).name}" se creó.`);
}

export function runRenameCategory(deps: CatalogDeps, id: unknown, name: unknown) {
  return guarded(deps, ["catalog:edit"], async () => {
    if (typeof id !== "string" || !id) throw new DomainError("DATOS_INVALIDOS", "Categoría inválida.");
    return `La categoría ahora se llama "${(await renameCategory(deps, id, name)).name}".`;
  });
}
