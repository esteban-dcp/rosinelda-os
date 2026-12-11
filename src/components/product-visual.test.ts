import { describe, expect, it } from "vitest";
import { productVisual } from "./product-visual-data";

describe("productVisual", () => {
  it("dibuja los sabores como bola de helado con el color de su sabor", () => {
    const mora = productVisual("Mora", "sabor");
    const fresa = productVisual("Fresa", "sabor");
    expect(mora.kind).toBe("scoop");
    expect(fresa.kind).toBe("scoop");
    expect(mora.flavor.base).not.toBe(fresa.flavor.base);
  });

  it("no confunde chocolate (contiene 'late') con un late frío", () => {
    expect(productVisual("Chocolate", "sabor").kind).toBe("scoop");
    expect(productVisual("Late frío", "bebida")).toMatchObject({ kind: "glass", ice: true });
  });

  it("guanábana con mora lleva vetas del segundo sabor y tolera tildes/mayúsculas", () => {
    expect(productVisual("GUANÁBANA con mora", "sabor").flavor.ripple).toBeDefined();
    expect(productVisual("Guanabana", "sabor").flavor.ripple).toBeUndefined();
    expect(productVisual("Tomate de árbol", "sabor").flavor.base).toBe(productVisual("tomate de arbol", "sabor").flavor.base);
  });

  it.each([
    ["Cono simple", "cono", "cone"],
    ["Cono doble", "cono", "cone-double"],
    ["Barquillo", "cono", "wafer"],
    ["Sirope de fresa", "topping", "syrup"],
    ["Grageas", "topping", "sprinkles"],
    ["Nueces", "topping", "nuts"],
    ["Crema chantilly", "topping", "cream"],
    ["Café", "bebida", "coffee"],
    ["Agua", "bebida", "water"],
    ["Helados de palo", "copa", "popsicle"],
  ])("%s → %s", (name, kind, expected) => {
    expect(productVisual(name, kind).kind).toBe(expected);
  });

  it("un sabor de nuez sigue siendo helado; un producto desconocido tiene respaldo", () => {
    expect(productVisual("Nuez", "sabor").kind).toBe("scoop");
    expect(productVisual("Algo nuevo").kind).toBe("sundae");
    expect(productVisual("Algo nuevo", "bebida").kind).toBe("glass");
  });
});
