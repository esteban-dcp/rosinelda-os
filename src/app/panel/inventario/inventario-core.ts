/** Núcleo de las acciones de inventario, sin dependencias de Next (probable con BD temporal). */
import { can } from "@/lib/auth/permissions";
import type { SessionUser } from "@/lib/auth/session-user";
import { DomainError } from "@/lib/domain/errors";
import {
  adjustStock,
  createSupply,
  receiveStock,
  setRecipe,
  updateSupply,
  type RecipeLine,
  type StockChangeResult,
  type SupplyRow,
} from "@/lib/services/inventory";
import type { Deps } from "@/lib/services/sales";

export type ActionFailure = { ok: false; status: 400 | 401 | 403 | 404 | 409 | 500; message: string };
export type ActionResult<T> = ({ ok: true; message: string } & T) | ActionFailure;

const FORBIDDEN = "Solo un administrador puede modificar el inventario.";

function failureFor(e: unknown, what: string): ActionFailure {
  if (e instanceof DomainError) {
    const status =
      e.code === "INSUMO_NO_ENCONTRADO" || e.code === "PRODUCTO_NO_ENCONTRADO"
        ? 404
        : e.code === "NOMBRE_DUPLICADO" || e.code === "UNIDAD_BLOQUEADA" || e.code === "STOCK_NEGATIVO" || e.code === "SIN_CAMBIOS"
          ? 409
          : 400;
    return { ok: false, status, message: e.message };
  }
  console.error(`${what} falló`, e);
  return { ok: false, status: 500, message: `No se pudo ${what}. Inténtalo de nuevo.` };
}

/** `user` null = sin sesión (401). Sin 'inventory:edit' = 403 sin tocar nada. */
async function guarded<T>(
  user: SessionUser | null,
  what: string,
  run: (user: SessionUser) => Promise<{ message: string } & T>,
): Promise<ActionResult<T>> {
  if (!user) return { ok: false, status: 401, message: "Tu sesión no es válida. Inicia sesión de nuevo." };
  if (!can(user.role, "inventory:edit")) return { ok: false, status: 403, message: FORBIDDEN };
  try {
    return { ok: true, ...(await run(user)) };
  } catch (e) {
    return failureFor(e, what);
  }
}

// El usuario SIEMPRE sale de la sesión; cualquier `userId` que mande el cliente se ignora.
const withUser = (raw: unknown, userId: string) =>
  ({ ...(typeof raw === "object" && raw !== null ? raw : {}), userId }) as Record<string, unknown>;

const qtyText = (n: number, u: string) => `${n.toLocaleString("es-EC")} ${u}`;

export const receiveStockCore = (deps: Deps, user: SessionUser | null, raw: unknown) =>
  guarded<{ result: StockChangeResult }>(user, "registrar el ingreso", async (u) => {
    const result = await receiveStock(deps, withUser(raw, u.id));
    return { result, message: `Ingreso registrado: +${qtyText(result.delta, result.unit)} de ${result.name}. Stock: ${qtyText(result.stockQty, result.unit)}.` };
  });

export const adjustStockCore = (deps: Deps, user: SessionUser | null, raw: unknown) =>
  guarded<{ result: StockChangeResult }>(user, "ajustar el stock", async (u) => {
    const result = await adjustStock(deps, withUser(raw, u.id));
    return { result, message: `Ajuste registrado en ${result.name}. Stock: ${qtyText(result.stockQty, result.unit)}.` };
  });

export const createSupplyCore = (deps: Deps, user: SessionUser | null, raw: unknown) =>
  guarded<{ supply: SupplyRow }>(user, "crear el insumo", async (u) => {
    const supply = await createSupply(deps, withUser(raw, u.id));
    return { supply, message: `Insumo "${supply.name}" creado.` };
  });

export const updateSupplyCore = (deps: Deps, user: SessionUser | null, raw: unknown) =>
  guarded<{ supply: SupplyRow }>(user, "guardar el insumo", async () => {
    const supply = await updateSupply(deps, raw);
    return { supply, message: `Insumo "${supply.name}" actualizado.` };
  });

export const setRecipeCore = (deps: Deps, user: SessionUser | null, raw: unknown) =>
  guarded<{ recipe: RecipeLine[] }>(user, "guardar la receta", async () => {
    const recipe = await setRecipe(deps, raw);
    return {
      recipe,
      message: recipe.length ? `Receta guardada (${recipe.length} ${recipe.length === 1 ? "insumo" : "insumos"}).` : "Receta vaciada: el producto queda sin receta.",
    };
  });
