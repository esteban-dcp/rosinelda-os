import { describe, expect, it } from "vitest";
import type { Promotion } from "@/lib/domain/totals";
import { computeTotals } from "@/lib/domain/totals";
import type { PosProduct } from "@/lib/services/pos-catalog";
import {
  addToCart,
  cartCount,
  centsToInput,
  changeFor,
  changeQty,
  filterProducts,
  loyaltyOptions,
  MAX_QTY,
  checkoutSignature,
  parseCash,
  parseDiscountForm,
  parsePercentToBps,
  previewOrder,
  previewTotals,
  previewWithDiscount,
  promotionNames,
  removeItem,
  setQty,
  stockBadge,
  syncWithCatalog,
  toCheckoutLines,
  type Cart,
  type CartItem,
} from "./cart";

const cono: PosProduct = { id: "p1", name: "Cono", description: "", priceCents: 200, imageUrl: null, categoryId: "c1", sellableUnits: 3 };
const copa: PosProduct = { id: "p2", name: "Copa", description: "", priceCents: 350, imageUrl: null, categoryId: "c1", sellableUnits: null };
const agotado: PosProduct = { ...cono, id: "p3", name: "Palo", sellableUnits: 0 };

describe("carrito", () => {
  it("agrega, suma y respeta el tope de stock", () => {
    let c: Cart = [];
    c = addToCart(c, cono);
    c = addToCart(c, cono);
    c = addToCart(c, cono);
    c = addToCart(c, cono); // tope 3
    expect(c).toHaveLength(1);
    expect(c[0].qty).toBe(3);
  });

  it("no agrega productos agotados", () => {
    expect(addToCart([], agotado)).toEqual([]);
  });

  it("sin receta el tope es MAX_QTY", () => {
    let c = addToCart([], copa);
    c = setQty(c, "p2", 500);
    expect(c[0].qty).toBe(MAX_QTY);
  });

  it("changeQty, setQty y quitar", () => {
    let c = addToCart([], copa);
    c = changeQty(c, "p2", 4);
    expect(c[0].qty).toBe(5);
    c = changeQty(c, "p2", -1);
    expect(c[0].qty).toBe(4);
    expect(setQty(c, "p2", 2.9)[0].qty).toBe(2);
    expect(setQty(c, "p2", Number.NaN)).toBe(c);
    expect(changeQty(c, "p2", -10)).toEqual([]);
    expect(removeItem(addToCart(c, cono), "p2").map((i) => i.productId)).toEqual(["p1"]);
  });

  it("cuenta unidades y envía solo ids y cantidades", () => {
    let c = addToCart([], copa);
    c = changeQty(c, "p2", 1);
    c = addToCart(c, cono);
    expect(cartCount(c)).toBe(3);
    expect(toCheckoutLines(c)).toEqual([
      { productId: "p2", qty: 2 },
      { productId: "p1", qty: 1 },
    ]);
  });

  it("syncWithCatalog recorta, actualiza precio y quita lo agotado o inexistente", () => {
    let c = addToCart([], copa);
    c = setQty(c, "p2", 10);
    c = addToCart(c, cono);
    const next = syncWithCatalog(c, [
      { ...copa, sellableUnits: 4, priceCents: 400 },
      { ...cono, sellableUnits: 0 },
    ]);
    expect(next).toHaveLength(1);
    expect(next[0]).toMatchObject({ productId: "p2", qty: 4, maxQty: 4, unitPriceCents: 400 });
  });
});

describe("vista previa de totales", () => {
  const now = 1_700_000_000_000;
  const promos: Promotion[] = [
    { id: "pr1", name: "Cono -10%", kind: "percent", value: 10, scope: "product", productId: "p1", active: true },
    { id: "pr2", name: "Vencida", kind: "percent", value: 90, scope: "all", endsAt: now - 1, active: true },
  ];

  it("es null con carrito vacío", () => {
    expect(previewTotals([], promos, 1500, now)).toBeNull();
  });

  it("coincide con computeTotals del dominio al centavo", () => {
    let c = addToCart([], cono);
    c = changeQty(c, "p1", 2);
    c = addToCart(c, copa);
    const t = previewTotals(c, promos, 1500, now)!;
    const direct = computeTotals(
      [
        { productId: "p1", categoryId: "c1", name: "Cono", unitPriceCents: 200, qty: 3 },
        { productId: "p2", categoryId: "c1", name: "Copa", unitPriceCents: 350, qty: 1 },
      ],
      promos,
      1500,
      now,
    );
    expect(t).toEqual(direct);
    // 950 subtotal, 60 de descuento, base 890, IVA 15 % = 133,5 -> 134
    expect(t.subtotalCents).toBe(950);
    expect(t.discountCents).toBe(60);
    expect(t.taxCents).toBe(134);
    expect(t.totalCents).toBe(1024);
    expect(promotionNames(t, promos).get("p1")).toBe("Cono -10%");
    expect(promotionNames(t, promos).has("p2")).toBe(false);
  });
});

describe("ayudas de caja", () => {
  it("calcula el vuelto y rechaza efectivo insuficiente", () => {
    expect(changeFor(1024, parseCash("20"))).toBe(976);
    expect(changeFor(1024, parseCash("10,24"))).toBe(0);
    expect(changeFor(1024, parseCash("10,23"))).toBeNull();
    expect(changeFor(1024, parseCash("abc"))).toBeNull();
  });

  it("etiquetas de stock", () => {
    expect(stockBadge(agotado)).toEqual({ kind: "agotado", label: "Agotado" });
    expect(stockBadge(cono)).toEqual({ kind: "bajo", label: "Quedan 3" });
    expect(stockBadge(copa)).toBeNull();
    expect(stockBadge({ sellableUnits: 40 })).toBeNull();
  });

  it("filtra por texto sin distinguir mayúsculas", () => {
    expect(filterProducts([cono, copa], " CO ")).toHaveLength(2);
    expect(filterProducts([cono, copa], "copa").map((p) => p.id)).toEqual(["p2"]);
  });
});

describe("centsToInput", () => {
  it("formatea sin coma flotante y se reparsea igual", () => {
    expect(centsToInput(1024)).toBe("10.24");
    expect(centsToInput(5)).toBe("0.05");
    expect(parseCash(centsToInput(1999))).toBe(1999);
  });
});

describe("descuento manual en el POS", () => {
  const now = 1_700_000_000_000;
  const promos: Promotion[] = [{ id: "pr1", name: "Cono -10%", kind: "percent", value: 10, scope: "product", productId: "p1", active: true }];
  const lines = [
    { productId: "p1", categoryId: "c1", name: "Cono", unitPriceCents: 200, qty: 3 },
    { productId: "p2", categoryId: "c1", name: "Copa", unitPriceCents: 350, qty: 1 },
  ];
  const cart = (): Cart => changeQty(addToCart(addToCart([], cono), copa), "p1", 2);
  const pct = (bps: number) => ({ kind: "percent" as const, bps, reason: "Cliente frecuente" });

  it("la vista previa coincide con computeTotals del dominio (mismo cálculo que el servidor)", () => {
    // subtotal 950; promo 60; promocionado 890; 10 % = 89; base 801; IVA 120,15 -> 120; total 921
    const { totals, error } = previewWithDiscount(cart(), promos, 1500, now, pct(1000), 1000);
    expect(error).toBeNull();
    expect(totals).toEqual(computeTotals(lines, promos, 1500, now, pct(1000)));
    expect(totals).toMatchObject({ subtotalCents: 950, promoDiscountCents: 60, manualDiscountCents: 89, discountCents: 149, baseCents: 801, taxCents: 120, totalCents: 921 });
    expect(previewTotals(cart(), promos, 1500, now, pct(1000))).toEqual(totals);
  });

  it("sobre el tope del cajero: error claro y totales SIN descuento; admin (tope null) sí puede", () => {
    const over = previewWithDiscount(cart(), promos, 1500, now, pct(1500), 1000);
    expect(over.error).toMatch(/máximo permitido al cajero \(10 %\)/);
    expect(over.totals).toEqual(previewTotals(cart(), promos, 1500, now));
    const admin = previewWithDiscount(cart(), promos, 1500, now, pct(1500), null);
    expect(admin.error).toBeNull();
    expect(admin.totals?.manualDiscountCents).toBe(134); // 15 % de 890 = 133,5 -> 134
  });

  it("monto mayor al subtotal del pedido: error; sin descuento o carrito vacío: sin error", () => {
    expect(previewWithDiscount(cart(), promos, 1500, now, { kind: "amount", cents: 100_000, reason: "Cortesía" }, null).error).toMatch(/no puede superar/);
    expect(previewWithDiscount(cart(), promos, 1500, now, null, 1000).error).toBeNull();
    expect(previewWithDiscount([], promos, 1500, now, pct(500), 1000)).toEqual({ totals: null, error: null });
  });

  it("porcentaje escrito -> bps", () => {
    expect(parsePercentToBps("10")).toBe(1000);
    expect(parsePercentToBps(" 7,5 ")).toBe(750);
    expect(parsePercentToBps("12.25")).toBe(1225);
    expect(parsePercentToBps("100")).toBe(10000);
    expect(parsePercentToBps("0,01")).toBe(1);
    for (const bad of ["0", "100,01", "101", "-5", "1,555", "abc", ""]) expect(parsePercentToBps(bad), bad).toBeNull();
  });

  it("formulario: valor y motivo con errores por campo", () => {
    expect(parseDiscountForm("percent", "10", " Cliente frecuente ")).toEqual({ ok: true, value: pct(1000) });
    expect(parseDiscountForm("amount", "1,50", "Cortesía")).toEqual({ ok: true, value: { kind: "amount", cents: 150, reason: "Cortesía" } });
    expect(parseDiscountForm("percent", "abc", "Cortesía")).toMatchObject({ ok: false, field: "value" });
    expect(parseDiscountForm("amount", "0", "Cortesía")).toMatchObject({ ok: false, field: "value" });
    expect(parseDiscountForm("amount", "1.555", "Cortesía")).toMatchObject({ ok: false, field: "value" });
    expect(parseDiscountForm("percent", "10", "ab")).toMatchObject({ ok: false, field: "reason" });
    expect(parseDiscountForm("percent", "10", "x".repeat(121))).toMatchObject({ ok: false, field: "reason" });
  });

  it("la clave de idempotencia cambia cuando cambia el descuento", () => {
    const c = cart();
    expect(checkoutSignature(c, null)).toBe(checkoutSignature(c, null, null));
    expect(checkoutSignature(c, null, pct(1000))).not.toBe(checkoutSignature(c, null));
    expect(checkoutSignature(c, null, pct(1000))).not.toBe(checkoutSignature(c, null, pct(500)));
    expect(checkoutSignature(c, null, pct(1000))).toBe(checkoutSignature(c, null, pct(1000)));
  });
});

describe("fidelidad en el carrito", () => {
  const cono = (qty = 1): CartItem => ({ productId: "p-cono", categoryId: "c1", name: "Cono", unitPriceCents: 200, qty, maxQty: 10 });
  const copa: CartItem = { productId: "p-copa", categoryId: "c1", name: "Copa", unitPriceCents: 350, qty: 1, maxQty: 10 };
  const agua: CartItem = { productId: "p-agua", categoryId: "c2", name: "Agua", unitPriceCents: 100, qty: 1, maxQty: 10 };
  const kind = (id: string) => ({ "p-cono": "cono", "p-copa": "copa", "p-agua": "otro" })[id];
  const NOW = 1_800_000_000_000;

  it("la firma de cobro cambia con el canje (otra clave de idempotencia)", () => {
    const a = checkoutSignature([cono(), agua], "c1", null, null);
    const b = checkoutSignature([cono(), agua], "c1", null, "p-cono");
    const c = checkoutSignature([cono(), agua], "c1", null, "p-agua");
    expect(new Set([a, b, c]).size).toBe(3);
    expect(checkoutSignature([cono(), agua], "c1")).toBe(a);
  });

  it("opciones: solo copa/cono/sabor, con valor = min(neto unitario, tope)", () => {
    const opts = loyaltyOptions([cono(3), copa, agua], kind, [], 1500, NOW, 300);
    expect(opts).toEqual([
      { productId: "p-cono", name: "Cono", qty: 3, unitNetCents: 200, rewardCents: 200 },
      { productId: "p-copa", name: "Copa", qty: 1, unitNetCents: 350, rewardCents: 300 }, // tope $3,00
    ]);
    expect(loyaltyOptions([], kind, [], 1500, NOW, 300)).toEqual([]);
  });

  it("vista previa con premio: mismos números que el servidor y premio separado", () => {
    // cono 200 + agua 100 = 300; premio 200; base 100; IVA 15; total 115
    const r = previewOrder([cono(), agua], [], 1500, NOW, null, 1000, { productId: "p-cono", capCents: 450 });
    expect(r.error).toBeNull();
    expect(r.loyaltyError).toBeNull();
    expect(r.totals).toMatchObject({ subtotalCents: 300, loyaltyDiscountCents: 200, promoDiscountCents: 0, manualDiscountCents: 0, baseCents: 100, taxCents: 15, totalCents: 115 });
  });

  it("el tope del cajero para el descuento manual se mide tras el premio (10 % de 100 = 10)", () => {
    const loy = { productId: "p-cono", capCents: 450 };
    const manual = (cents: number) => ({ kind: "amount" as const, cents, reason: "Cortesía" });
    expect(previewOrder([cono(), agua], [], 1500, NOW, manual(11), 1000, loy).error).toMatch(/máximo permitido/);
    expect(previewOrder([cono(), agua], [], 1500, NOW, manual(10), 1000, loy).error).toBeNull();
    expect(previewOrder([cono(), agua], [], 1500, NOW, manual(11), null, loy).totals?.manualDiscountCents).toBe(11); // administrador
  });

  it("premio inválido para el pedido (línea ausente o ya gratis): se descarta con aviso", () => {
    const r = previewOrder([agua], [], 1500, NOW, null, 1000, { productId: "p-cono", capCents: 450 });
    expect(r.loyaltyError).toMatch(/ya no aplica/);
    expect(r.totals).toMatchObject({ loyaltyDiscountCents: 0, totalCents: 115 });
    const free = previewOrder([cono()], [{ id: "x", name: "100 %", kind: "percent", value: 100, scope: "all", active: true }], 1500, NOW, null, 1000, { productId: "p-cono", capCents: 450 });
    expect(free.loyaltyError).toMatch(/ya no aplica/);
  });
});
