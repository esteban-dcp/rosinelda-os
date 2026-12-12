import { describe, expect, it } from "vitest";
import { NO_RECIPE_NOTICE, showNoRecipeNotice } from "./recipe-notice";

describe("showNoRecipeNotice", () => {
  it("avisa solo si el producto está activo y no tiene receta", () => {
    expect(showNoRecipeNotice({ active: true, hasRecipe: false })).toBe(true);
    expect(showNoRecipeNotice({ active: true, hasRecipe: true })).toBe(false);
    expect(showNoRecipeNotice({ active: false, hasRecipe: false })).toBe(false);
    expect(showNoRecipeNotice({ active: false, hasRecipe: true })).toBe(false);
  });
  it("el texto del aviso es el acordado", () => {
    expect(NO_RECIPE_NOTICE).toBe("Sin receta: no descuenta stock ni se bloquea por falta de insumos");
  });
});
