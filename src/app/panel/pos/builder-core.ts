/**
 * Núcleo puro del armador de helados del POS (sin React). Un helado armado NO es un producto
 * nuevo: se convierte en una línea de carrito por componente (base, cada sabor y cada topping),
 * así el stock se descuenta por receta, las promociones aplican y createSale no cambia.
 * Precios en centavos y SIN IVA (el IVA lo calculan el carrito y el servidor como siempre).
 */
import type { PosCategory, PosProduct } from "@/lib/services/pos-catalog";
import { addToCart, maxQtyFor, type Cart } from "./cart";

export const BUILDER_STEPS = ["base", "sabores", "toppings", "resumen"] as const;
export type BuilderStep = (typeof BUILDER_STEPS)[number];

export const STEP_LABELS: Record<BuilderStep, string> = {
  base: "Base",
  sabores: "Sabores",
  toppings: "Toppings",
  resumen: "Resumen",
};

/**
 * Tope de bolas por base (nombre normalizado: minúsculas y sin tildes). Un cono simple sostiene
 * 2 bolas; el cono doble (reforzado) y el barquillo, 3. Las bases que no están aquí usan el tope
 * por tipo: conos 2 y copas/vasos 4 (caben más bolas).
 */
export const SCOOP_CAP_BY_BASE: Readonly<Record<string, number>> = {
  "cono simple": 2,
  "cono doble": 3,
  barquillo: 3,
};
export const DEFAULT_CONE_CAP = 2;
export const DEFAULT_CUP_CAP = 4;
/** Porciones de un mismo topping por helado. */
export const MAX_TOPPING_QTY = 2;

/** Una copa/vaso solo es base si su descripción dice que los sabores se eligen aparte. */
const CUP_BASE_RE = /eli[gj]\w*\s+(tus|sus|los)\s+sabores|sin\s+bolas/;

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

export type BaseKind = "cono" | "copa";
export type BuilderBase = { product: PosProduct; kind: BaseKind; maxScoops: number };
export type BuilderCatalog = {
  bases: BuilderBase[];
  flavors: PosProduct[];
  toppings: PosProduct[];
};

export function scoopCapFor(name: string, kind: BaseKind): number {
  return SCOOP_CAP_BY_BASE[norm(name)] ?? (kind === "cono" ? DEFAULT_CONE_CAP : DEFAULT_CUP_CAP);
}

export function isCupBase(p: Pick<PosProduct, "description">): boolean {
  return CUP_BASE_RE.test(norm(p.description));
}

/** Bases (conos y copas-base), sabores y toppings del catálogo del POS. */
export function builderCatalog(categories: readonly PosCategory[]): BuilderCatalog {
  const out: BuilderCatalog = { bases: [], flavors: [], toppings: [] };
  for (const c of categories) {
    for (const p of c.products) {
      if (c.kind === "cono") out.bases.push({ product: p, kind: "cono", maxScoops: scoopCapFor(p.name, "cono") });
      else if (c.kind === "copa" && isCupBase(p)) out.bases.push({ product: p, kind: "copa", maxScoops: scoopCapFor(p.name, "copa") });
      else if (c.kind === "sabor") out.flavors.push(p);
      else if (c.kind === "topping") out.toppings.push(p);
    }
  }
  return out;
}

/** Se puede armar si hay al menos una base y un sabor activos. */
export function canBuild(cat: BuilderCatalog): boolean {
  return cat.bases.length > 0 && cat.flavors.length > 0;
}

/** Unidades que aún se pueden agregar de un producto, descontando lo que ya está en el pedido. */
export function availableFor(p: PosProduct, cart: Cart): number {
  const inCart = cart.find((i) => i.productId === p.id)?.qty ?? 0;
  return Math.max(0, maxQtyFor(p) - inCart);
}

/** Selección del armador. El orden de inserción de `flavors` es el orden en que se apilan las bolas. */
export type Selection = {
  baseId: string | null;
  flavors: Readonly<Record<string, number>>;
  toppings: Readonly<Record<string, number>>;
};

export const EMPTY_SELECTION: Selection = { baseId: null, flavors: {}, toppings: {} };

/** Selección inicial: la primera base con stock (el cajero puede ir directo a los sabores). */
export function initialSelection(cat: BuilderCatalog, cart: Cart): Selection {
  const base = cat.bases.find((b) => availableFor(b.product, cart) > 0);
  return { ...EMPTY_SELECTION, baseId: base?.product.id ?? null };
}

export function baseOf(sel: Selection, cat: BuilderCatalog): BuilderBase | null {
  return cat.bases.find((b) => b.product.id === sel.baseId) ?? null;
}

export function scoopCount(sel: Selection): number {
  return Object.values(sel.flavors).reduce((n, q) => n + q, 0);
}

/** Bolas en orden de apilado (un id por bola). */
export function scoopStack(sel: Selection): string[] {
  return Object.entries(sel.flavors).flatMap(([id, q]) => Array.from({ length: q }, () => id));
}

/** Recorta los sabores al tope, quitando primero las últimas bolas agregadas. */
function trimFlavors(flavors: Readonly<Record<string, number>>, cap: number): Record<string, number> {
  const out: Record<string, number> = {};
  let left = cap;
  for (const [id, q] of Object.entries(flavors)) {
    const take = Math.min(q, left);
    if (take > 0) out[id] = take;
    left -= take;
  }
  return out;
}

/** Cambia la base (si tiene stock); si el nuevo tope es menor se quitan las bolas sobrantes. */
export function chooseBase(sel: Selection, cat: BuilderCatalog, cart: Cart, baseId: string): Selection {
  const base = cat.bases.find((b) => b.product.id === baseId);
  if (!base || availableFor(base.product, cart) < 1) return sel;
  return { ...sel, baseId, flavors: trimFlavors(sel.flavors, base.maxScoops) };
}

/** Máximo de bolas de un sabor dado el tope de la base, las otras bolas y el stock. */
export function flavorMax(sel: Selection, cat: BuilderCatalog, cart: Cart, flavorId: string): number {
  const base = baseOf(sel, cat);
  const p = cat.flavors.find((f) => f.id === flavorId);
  if (!base || !p) return 0;
  const mine = sel.flavors[flavorId] ?? 0;
  return Math.min(base.maxScoops - (scoopCount(sel) - mine), availableFor(p, cart));
}

export function toppingMax(cat: BuilderCatalog, cart: Cart, toppingId: string): number {
  const p = cat.toppings.find((t) => t.id === toppingId);
  return p ? Math.min(MAX_TOPPING_QTY, availableFor(p, cart)) : 0;
}

function withQty(rec: Readonly<Record<string, number>>, id: string, qty: number): Record<string, number> {
  const out = { ...rec };
  if (qty > 0) out[id] = qty;
  else delete out[id];
  return out;
}

/** Suma/resta bolas de un sabor, limitado a [0, flavorMax]. */
export function changeFlavor(sel: Selection, cat: BuilderCatalog, cart: Cart, flavorId: string, delta: number): Selection {
  const cur = sel.flavors[flavorId] ?? 0;
  const next = Math.max(0, Math.min(cur + Math.trunc(delta), flavorMax(sel, cat, cart, flavorId)));
  if (next === cur) return sel;
  return { ...sel, flavors: withQty(sel.flavors, flavorId, next) };
}

/** Suma/resta porciones de un topping, limitado a [0, toppingMax]. */
export function changeTopping(sel: Selection, cat: BuilderCatalog, cart: Cart, toppingId: string, delta: number): Selection {
  const cur = sel.toppings[toppingId] ?? 0;
  const next = Math.max(0, Math.min(cur + Math.trunc(delta), toppingMax(cat, cart, toppingId)));
  if (next === cur) return sel;
  return { ...sel, toppings: withQty(sel.toppings, toppingId, next) };
}

export type BuilderIssue = { step: BuilderStep; message: string };

/** Primer problema de la selección (null = se puede agregar al pedido). */
export function validateSelection(sel: Selection, cat: BuilderCatalog, cart: Cart): BuilderIssue | null {
  const base = baseOf(sel, cat);
  if (!base) return { step: "base", message: "Elija un cono o una copa." };
  if (availableFor(base.product, cart) < 1) return { step: "base", message: `${base.product.name} está agotado.` };
  const n = scoopCount(sel);
  if (n < 1) return { step: "sabores", message: "Elija al menos 1 bola de helado." };
  if (n > base.maxScoops) return { step: "sabores", message: `${base.product.name} lleva hasta ${base.maxScoops} bolas.` };
  for (const [id, q] of Object.entries(sel.flavors)) {
    const p = cat.flavors.find((f) => f.id === id);
    if (!p) return { step: "sabores", message: "Un sabor elegido ya no está disponible." };
    if (q > availableFor(p, cart)) return { step: "sabores", message: `No hay stock para ${q} bola${q === 1 ? "" : "s"} de ${p.name}.` };
  }
  for (const [id, q] of Object.entries(sel.toppings)) {
    const p = cat.toppings.find((t) => t.id === id);
    if (!p) return { step: "toppings", message: "Un topping elegido ya no está disponible." };
    if (q > MAX_TOPPING_QTY) return { step: "toppings", message: `Máximo ${MAX_TOPPING_QTY} porciones de ${p.name}.` };
    if (q > availableFor(p, cart)) return { step: "toppings", message: `No hay stock para ${p.name}.` };
  }
  return null;
}

/** ¿Se puede pasar del paso `step` al siguiente? Devuelve el motivo si no. */
export function stepIssue(step: BuilderStep, sel: Selection, cat: BuilderCatalog, cart: Cart): BuilderIssue | null {
  const issue = validateSelection(sel, cat, cart);
  if (!issue) return null;
  const order = BUILDER_STEPS.indexOf(step);
  return BUILDER_STEPS.indexOf(issue.step) <= order ? issue : null;
}

export type BuilderLine = { product: PosProduct; qty: number; role: "base" | "sabor" | "topping" };

/** Componentes del helado en orden: base, sabores (orden de apilado) y toppings. */
export function builderLines(sel: Selection, cat: BuilderCatalog): BuilderLine[] {
  const lines: BuilderLine[] = [];
  const base = baseOf(sel, cat);
  if (base) lines.push({ product: base.product, qty: 1, role: "base" });
  for (const [id, qty] of Object.entries(sel.flavors)) {
    const p = cat.flavors.find((f) => f.id === id);
    if (p && qty > 0) lines.push({ product: p, qty, role: "sabor" });
  }
  for (const [id, qty] of Object.entries(sel.toppings)) {
    const p = cat.toppings.find((t) => t.id === id);
    if (p && qty > 0) lines.push({ product: p, qty, role: "topping" });
  }
  return lines;
}

/** Precio del helado: suma de componentes en centavos, sin promociones ni IVA. */
export function builderTotalCents(sel: Selection, cat: BuilderCatalog): number {
  return builderLines(sel, cat).reduce((s, l) => s + l.product.priceCents * l.qty, 0);
}

/**
 * Agrega el helado al pedido: una línea por componente (si ya está, suma cantidades).
 * Devuelve el carrito sin cambios si la selección no es válida (nunca agrega a medias).
 */
export function addBuildToCart(cart: Cart, sel: Selection, cat: BuilderCatalog): Cart {
  if (validateSelection(sel, cat, cart)) return cart;
  let next = cart;
  for (const l of builderLines(sel, cat)) {
    for (let i = 0; i < l.qty; i++) next = addToCart(next, l.product);
  }
  return next;
}

// ───────────── Sitio público ("Arma tu helado"): misma lógica, sin carrito ni stock ─────────────

/** Producto de la carta pública (sin stock: el sitio no muestra existencias). */
export type MenuProductLike = { id: string; name: string; description: string; priceCents: number; imageUrl: string | null };

/** Carta pública → categorías del armador. `sellableUnits: null` = sin tope de stock (solo se arma, no se vende). */
export function categoriesFromMenu(menu: readonly { id: string; name: string; kind: string; products: readonly MenuProductLike[] }[]): PosCategory[] {
  return menu.map((c) => ({
    id: c.id,
    name: c.name,
    kind: c.kind,
    products: c.products.map((p) => ({ ...p, categoryId: c.id, sellableUnits: null })),
  }));
}

const listFmt = new Intl.ListFormat("es", { style: "long", type: "conjunction" });

/** "Cono simple con 3 bolas: Mora (2) y Coco · Toppings: Chispas de chocolate". */
export function describeBuild(sel: Selection, cat: BuilderCatalog): string {
  const base = baseOf(sel, cat);
  if (!base) return "Elige un recipiente para empezar.";
  const lines = builderLines(sel, cat);
  const part = (role: BuilderLine["role"]) =>
    lines.filter((l) => l.role === role).map((l) => (l.qty > 1 ? `${l.product.name} (${l.qty})` : l.product.name));
  const n = scoopCount(sel);
  if (n === 0) return `${base.product.name}, todavía sin bolas.`;
  const toppings = part("topping");
  return `${base.product.name} con ${n} ${n === 1 ? "bola" : "bolas"}: ${listFmt.format(part("sabor"))}${
    toppings.length ? ` · Toppings: ${listFmt.format(toppings)}` : ""
  }`;
}
