export type Role = "admin" | "cajero";

export const ACTIONS = [
  "sell",
  "sale:discount",
  "invoice:view",
  "invoice:void",
  "catalog:view",
  "catalog:edit",
  "price:edit",
  "inventory:view",
  "inventory:edit",
  "promo:view",
  "promo:edit",
  "dashboard:view",
  "kitchen:view",
  "kitchen:update",
  "settings:edit",
  "report:export", // descargar ventas, inventario y lista de compras en CSV (solo admin)
] as const;

export type Action = (typeof ACTIONS)[number];

const CASHIER_ACTIONS: ReadonlySet<Action> = new Set<Action>([
  "sell",
  "sale:discount", // el tope del cajero (`discount_max_bps`) se valida en servidor al vender
  "invoice:view",
  "catalog:view",
  "inventory:view",
  "promo:view",
  "dashboard:view",
  "kitchen:view",
  "kitchen:update", // avanzar el estado de preparación de un pedido; no es edición de catálogo
]);

/** Matriz de permisos. Admin: todo. Cajero: vender y consultar (nunca editar). */
export function can(role: Role | null | undefined, action: Action): boolean {
  if (role === "admin") return true;
  if (role === "cajero") return CASHIER_ACTIONS.has(action);
  return false;
}
