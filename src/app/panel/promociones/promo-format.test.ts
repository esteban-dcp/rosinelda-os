import { describe, expect, it } from "vitest";
import {
  describePromotion,
  describeValidity,
  discountExample,
  fromLocalInput,
  pickExampleProduct,
  toLocalInput,
} from "./promo-format";

describe("textos", () => {
  it("describe porcentaje y descuento fijo", () => {
    expect(describePromotion({ kind: "percent", value: 20, scope: "category", scopeName: "Conos" })).toBe("20 % de descuento en Conos");
    expect(describePromotion({ kind: "percent", value: 12.5, scope: "all", scopeName: null })).toBe("12,5 % de descuento en todo el menú");
    expect(describePromotion({ kind: "fixed", value: 50, scope: "product", scopeName: "Copa Amor" })).toBe("$0,50 menos por unidad en Copa Amor");
  });
  it("vigencia", () => {
    expect(describeValidity({ startsAt: null, endsAt: null })).toBe("Sin límite de fechas");
    expect(describeValidity({ startsAt: null, endsAt: 1_800_000_000_000 })).toMatch(/^Hasta el /);
  });
});

describe("fechas en Guayaquil (UTC-5)", () => {
  it("convierte ida y vuelta", () => {
    const ms = fromLocalInput("2026-12-24T08:30");
    expect(ms).toBe(Date.UTC(2026, 11, 24, 13, 30));
    expect(toLocalInput(ms as number)).toBe("2026-12-24T08:30");
    expect(toLocalInput(null)).toBe("");
    expect(fromLocalInput("")).toBeNull();
    expect(fromLocalInput("mañana")).toBeUndefined();
  });
});

describe("ejemplo de POS", () => {
  const prods = [
    { id: "a", name: "Cono", priceCents: 200, categoryId: "c1" },
    { id: "b", name: "Copa", priceCents: 350, categoryId: "c2" },
  ];
  it("usa computeTotals", () => {
    const p = { id: "p", name: "x", kind: "percent" as const, value: 20, scope: "category" as const, productId: null, categoryId: "c2" };
    const ex = pickExampleProduct(p, prods)!;
    expect(ex.id).toBe("b");
    expect(discountExample(p, ex)).toEqual({ before: 350, after: 280, discount: 70 });
    expect(discountExample({ ...p, kind: "fixed", value: 500 }, ex).after).toBe(0); // tope: nunca supera el subtotal
  });
  it("sin producto aplicable devuelve null", () => {
    expect(pickExampleProduct({ scope: "product", productId: "zz", categoryId: null }, prods)).toBeNull();
  });
});
