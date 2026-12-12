/** Aviso del catálogo: un producto activo sin receta no descuenta stock ni se bloquea por falta de insumos. */
export const NO_RECIPE_NOTICE = "Sin receta: no descuenta stock ni se bloquea por falta de insumos";
export const NEW_PRODUCT_RECIPE_NOTE =
  "Tras crear el producto, defina su receta en Inventario; sin receta no descuenta stock ni se bloquea por falta de insumos.";

export function showNoRecipeNotice(p: { active: boolean; hasRecipe: boolean }): boolean {
  return p.active && !p.hasRecipe;
}
