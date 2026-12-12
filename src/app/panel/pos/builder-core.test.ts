import { describe, expect, it } from "vitest";
import type { PosCategory, PosProduct } from "@/lib/services/pos-catalog";
import { addToCart, type Cart } from "./cart";
import {
  addBuildToCart,
  builderCatalog,
  builderLines,
  builderTotalCents,
  canBuild,
  categoriesFromMenu,
  changeFlavor,
  describeBuild,
  changeTopping,
  chooseBase,
  DEFAULT_CUP_CAP,
  EMPTY_SELECTION,
  flavorMax,
  initialSelection,
  isCupBase,
  scoopCapFor,
  scoopStack,
  stepIssue,
  validateSelection,
  type Selection,
} from "./builder-core";

const prod = (id: string, name: string, priceCents: number, sellableUnits: number | null, categoryId: string, description = ""): PosProduct => ({
  id,
  name,
  description,
  priceCents,
  imageUrl: null,
  categoryId,
  sellableUnits,
});

const simple = prod("b1", "Cono simple", 50, 10, "cc", "Cono crocante (sin bolas; elige tus sabores).");
const doble = prod("b2", "Cono doble", 80, 10, "cc", "Cono reforzado doble (sin bolas; elige tus sabores).");
const vaso = prod("b3", "Vaso", 30, null, "cp", "Vaso para helado; elige tus sabores.");
const copaMix = prod("cx", "Copa Mix", 500, 10, "cp", "Cuatro bolas a elección con toppings.");
const mora = prod("s1", "Mora", 120, 3, "cs");
const vainilla = prod("s2", "Vainilla", 100, 10, "cs");
const nuez = prod("s3", "Nuez", 150, 0, "cs");
const grageas = prod("t1", "Grageas", 40, 10, "ct");
const nueces = prod("t2", "Nueces", 70, 1, "ct");

const CATS: PosCategory[] = [
  { id: "cs", name: "Sabores", kind: "sabor", products: [mora, vainilla, nuez] },
  { id: "cc", name: "Conos", kind: "cono", products: [simple, doble] },
  { id: "cp", name: "Copas", kind: "copa", products: [copaMix, vaso] },
  { id: "ct", name: "Toppings", kind: "topping", products: [grageas, nueces] },
];
const cat = builderCatalog(CATS);

const sel = (over: Partial<Selection>): Selection => ({ ...EMPTY_SELECTION, ...over });

describe("catálogo del armador", () => {
  it("bases = conos + copas cuya descripción dice que los sabores se eligen", () => {
    expect(cat.bases.map((b) => [b.product.name, b.kind, b.maxScoops])).toEqual([
      ["Cono simple", "cono", 2],
      ["Cono doble", "cono", 3],
      ["Vaso", "copa", DEFAULT_CUP_CAP],
    ]);
    expect(cat.flavors.map((f) => f.id)).toEqual(["s1", "s2", "s3"]);
    expect(cat.toppings.map((t) => t.id)).toEqual(["t1", "t2"]);
    expect(isCupBase(copaMix)).toBe(false);
    expect(isCupBase({ description: "Copa vacía: ELIJA SUS SABORES" })).toBe(true);
  });

  it("topes por base con nombre normalizado y por tipo", () => {
    expect(scoopCapFor("Cono Simple", "cono")).toBe(2);
    expect(scoopCapFor("Barquillo", "cono")).toBe(3);
    expect(scoopCapFor("Cono gigante", "cono")).toBe(2);
    expect(scoopCapFor("Copa grande", "copa")).toBe(4);
  });

  it("sin conos o sin sabores no se puede armar", () => {
    expect(canBuild(cat)).toBe(true);
    expect(canBuild(builderCatalog(CATS.filter((c) => c.kind !== "cono" && c.kind !== "copa")))).toBe(false);
    expect(canBuild(builderCatalog(CATS.filter((c) => c.kind !== "sabor")))).toBe(false);
  });
});

describe("selección", () => {
  it("la selección inicial es la primera base con stock (descontando el pedido)", () => {
    expect(initialSelection(cat, []).baseId).toBe("b1");
    let cart: Cart = [];
    for (let i = 0; i < 10; i++) cart = addToCart(cart, simple);
    expect(initialSelection(cat, cart).baseId).toBe("b2");
  });

  it("respeta el tope de bolas de la base", () => {
    let s = sel({ baseId: "b1" });
    s = changeFlavor(s, cat, [], "s2", 1);
    s = changeFlavor(s, cat, [], "s1", 5);
    expect(s.flavors).toEqual({ s2: 1, s1: 1 }); // tope 2
    expect(flavorMax(s, cat, [], "s2")).toBe(1);
    expect(changeFlavor(s, cat, [], "s2", 1)).toBe(s);
  });

  it("respeta el stock del sabor y lo que ya está en el pedido", () => {
    const cart = addToCart(addToCart([], mora), mora); // quedan 1 de 3
    let s = sel({ baseId: "b3" });
    s = changeFlavor(s, cat, cart, "s1", 3);
    expect(s.flavors).toEqual({ s1: 1 });
    expect(flavorMax(s, cat, cart, "s3")).toBe(0); // Nuez sin stock
    expect(changeFlavor(s, cat, cart, "s3", 1)).toBe(s);
  });

  it("bajar a 0 quita el sabor; no baja de 0", () => {
    let s = changeFlavor(sel({ baseId: "b1" }), cat, [], "s2", 1);
    s = changeFlavor(s, cat, [], "s2", -1);
    expect(s.flavors).toEqual({});
    expect(changeFlavor(s, cat, [], "s2", -1)).toBe(s);
  });

  it("cambiar a una base de menor tope recorta las últimas bolas", () => {
    let s = sel({ baseId: "b3" });
    s = changeFlavor(s, cat, [], "s2", 2);
    s = changeFlavor(s, cat, [], "s1", 2);
    expect(scoopStack(s)).toEqual(["s2", "s2", "s1", "s1"]);
    s = chooseBase(s, cat, [], "b1");
    expect(s).toEqual({ baseId: "b1", flavors: { s2: 2 }, toppings: {} });
  });

  it("no elige bases inexistentes ni agotadas", () => {
    const s = sel({ baseId: "b1" });
    expect(chooseBase(s, cat, [], "zz")).toBe(s);
    expect(chooseBase(s, cat, [], "cx")).toBe(s); // Copa Mix no es base
    let cart: Cart = [];
    for (let i = 0; i < 10; i++) cart = addToCart(cart, doble);
    expect(chooseBase(s, cat, cart, "b2")).toBe(s);
  });

  it("toppings: el mismo topping repetido suma hasta 2 y respeta su stock", () => {
    let s = sel({ baseId: "b1" });
    s = changeTopping(s, cat, [], "t1", 1);
    s = changeTopping(s, cat, [], "t1", 1);
    s = changeTopping(s, cat, [], "t1", 1);
    s = changeTopping(s, cat, [], "t2", 2);
    expect(s.toppings).toEqual({ t1: 2, t2: 1 });
  });
});

describe("validación y pasos", () => {
  it("base sin sabores no pasa del paso de sabores", () => {
    const s = sel({ baseId: "b1" });
    expect(stepIssue("base", s, cat, [])).toBeNull();
    expect(stepIssue("sabores", s, cat, [])).toEqual({ step: "sabores", message: "Elija al menos 1 bola de helado." });
    expect(validateSelection(EMPTY_SELECTION, cat, [])?.step).toBe("base");
  });

  it("detecta selecciones que el stock ya no permite (p. ej. tras otra venta)", () => {
    const s = sel({ baseId: "b1", flavors: { s3: 1 } });
    expect(validateSelection(s, cat, [])?.message).toBe("No hay stock para 1 bola de Nuez.");
    expect(validateSelection(sel({ baseId: "b1", flavors: { s2: 3 } }), cat, [])?.message).toBe("Cono simple lleva hasta 2 bolas.");
    expect(validateSelection(sel({ baseId: "b1", flavors: { s2: 1 }, toppings: { t1: 3 } }), cat, [])?.step).toBe("toppings");
    expect(validateSelection(sel({ baseId: "b1", flavors: { s2: 1 }, toppings: { t1: 2 } }), cat, [])).toBeNull();
  });
});

describe("precio y líneas de carrito", () => {
  // Cono doble 0,80 + Mora 2 × 1,20 + Vainilla 1,00 + Grageas 2 × 0,40 + Nueces 0,70
  // = 0,80 + 2,40 + 1,00 + 0,80 + 0,70 = 5,70
  const s: Selection = { baseId: "b2", flavors: { s1: 2, s2: 1 }, toppings: { t1: 2, t2: 1 } };

  it("total al centavo (oráculo manual)", () => {
    expect(builderTotalCents(s, cat)).toBe(570);
    expect(builderTotalCents(sel({ baseId: "b1", flavors: { s2: 1 } }), cat)).toBe(150);
    expect(builderTotalCents(EMPTY_SELECTION, cat)).toBe(0);
  });

  it("una línea por componente en orden base, sabores, toppings", () => {
    expect(builderLines(s, cat).map((l) => [l.product.name, l.qty, l.role])).toEqual([
      ["Cono doble", 1, "base"],
      ["Mora", 2, "sabor"],
      ["Vainilla", 1, "sabor"],
      ["Grageas", 2, "topping"],
      ["Nueces", 1, "topping"],
    ]);
  });

  it("agrega al pedido sumando a las líneas existentes", () => {
    const cart = addToCart([], vainilla);
    const next = addBuildToCart(cart, s, cat);
    expect(next.map((i) => [i.productId, i.qty, i.unitPriceCents])).toEqual([
      ["s2", 2, 100],
      ["b2", 1, 80],
      ["s1", 2, 120],
      ["t1", 2, 40],
      ["t2", 1, 70],
    ]);
    // Dos helados iguales: 2 conos, 4 moras… pero Mora solo tiene 3 → el segundo no se agrega.
    expect(addBuildToCart(next, s, cat)).toBe(next);
  });

  it("selección inválida no toca el pedido", () => {
    const cart: Cart = [];
    expect(addBuildToCart(cart, sel({ baseId: "b1" }), cat)).toBe(cart);
  });
});

describe("sitio público: categoriesFromMenu + describeBuild (sin carrito ni stock)", () => {
  const menu = [
    { id: "c1", name: "Conos", kind: "cono", products: [{ id: "b1", name: "Cono simple", description: "", priceCents: 50, imageUrl: null }] },
    { id: "c2", name: "Copas", kind: "copa", products: [
      { id: "b2", name: "Copa clásica", description: "Elige tus sabores", priceCents: 120, imageUrl: null },
      { id: "x1", name: "Copa Rosinelda", description: "Copa de la casa", priceCents: 450, imageUrl: null },
    ] },
    { id: "c3", name: "Sabores", kind: "sabor", products: [
      { id: "f1", name: "Mora", description: "", priceCents: 100, imageUrl: null },
      { id: "f2", name: "Coco", description: "", priceCents: 110, imageUrl: null },
    ] },
    { id: "c4", name: "Toppings", kind: "topping", products: [
      { id: "t1", name: "Chispas", description: "", priceCents: 30, imageUrl: null },
      { id: "t2", name: "Crema", description: "", priceCents: 40, imageUrl: null },
    ] },
  ];
  const cat = builderCatalog(categoriesFromMenu(menu));

  it("usa la misma lógica del POS: copas-base por descripción, sin tope de stock", () => {
    expect(cat.bases.map((b) => [b.product.id, b.kind, b.maxScoops])).toEqual([["b1", "cono", 2], ["b2", "copa", DEFAULT_CUP_CAP]]);
    expect(cat.flavors.every((f) => f.sellableUnits === null && f.categoryId === "c3")).toBe(true);
    let sel = chooseBase(EMPTY_SELECTION, cat, [], "b2");
    for (let i = 0; i < 6; i++) sel = changeFlavor(sel, cat, [], "f1", 1);
    expect(sel.flavors).toEqual({ f1: DEFAULT_CUP_CAP }); // tope por recipiente, no por stock
  });

  it("precio = suma de componentes sin IVA (oráculo a mano) y resumen en texto", () => {
    let sel = chooseBase(EMPTY_SELECTION, cat, [], "b1");
    expect(describeBuild(EMPTY_SELECTION, cat)).toBe("Elige un recipiente para empezar.");
    expect(describeBuild(sel, cat)).toBe("Cono simple, todavía sin bolas.");
    sel = changeFlavor(sel, cat, [], "f1", 1);
    expect(describeBuild(sel, cat)).toBe("Cono simple con 1 bola: Mora");
    sel = changeFlavor(sel, cat, [], "f1", 1);
    sel = chooseBase(sel, cat, [], "b2");
    sel = changeFlavor(sel, cat, [], "f2", 1);
    sel = changeTopping(sel, cat, [], "t1", 2);
    sel = changeTopping(sel, cat, [], "t2", 1);
    expect(builderTotalCents(sel, cat)).toBe(120 + 2 * 100 + 110 + 2 * 30 + 40);
    expect(describeBuild(sel, cat)).toBe("Copa clásica con 3 bolas: Mora (2) y Coco · Toppings: Chispas (2) y Crema");
  });
});
