/**
 * E2E de las bases del concurso contra el entorno de producción (o E2E_BASE_URL), parte 2.
 *
 * Se ejecuta DESPUÉS de produccion.spec.ts (orden alfabético, 1 worker) pero es autosuficiente:
 * no comparte estado con la parte 1. Cubre descuento manual (tope del cajero, motivo, admin),
 * factura con QR y ticket 80 mm, PWA y API pública, programa de puntos de punta a punta,
 * sugerencia de reposición, "Helado del día" y, al final, `pnpm db:verify` contra la base real.
 * Las cifras salen de la UI y de oráculos con enteros (IVA 15 % half-up), no de números fijos.
 * Crea datos reales (ventas, un cliente de prueba): usar solo contra una base de demostración y
 * restaurarla con `pnpm db:seed --reset`.
 */
import { execSync } from "node:child_process";
import { expect, request as pwRequest, test, type Page } from "@playwright/test";
import { BASE_URL } from "./base-url";
import {
  addToCart,
  ADMIN,
  APPROVED_LAST4,
  aside,
  bpsText,
  CAJERO,
  cartCents,
  checkCartTotals,
  checkInvoice,
  createCustomerInPos,
  dialog,
  escapeRe,
  finishSale,
  fmtCents,
  INVOICE_RE,
  intOf,
  login,
  newActor,
  openCustomerDialog,
  openDiscountForm,
  openPayment,
  openPos,
  parseMoney,
  payCashExact,
  percentOf,
  productButton,
  readCapBps,
  readRecipe,
  readStock,
  selectMethod,
  submitPayment,
  taxOf,
  selectCustomer,
  type Actor,
  type Sale,
} from "./helpers";

test.describe.configure({ mode: "serial" });

let cajero: Actor;
let admin: Actor;
/** Tope de descuento del cajero (bps) leído de la UI en p1. */
let cashierCap = 0;
/** Factura con descuento manual creada en p1 (la usa q). */
let sharedInvoice: { id: string; label: string };

test.beforeAll(async ({ browser }) => {
  cajero = await newActor(browser);
  admin = await newActor(browser);
  await login(cajero.page, CAJERO);
  await login(admin.page, ADMIN);
});

test.afterAll(async () => {
  await cajero?.ctx.close();
  await admin?.ctx.close();
});

/** Producto barato y elegible para el programa de puntos (categoría sabor). */
const CHEAP = "Vainilla";
/** Producto de venta de descuentos (sabor, sin promoción propia). */
const DISC = { name: "Fresa", qty: 3 };
/** Copa cuyo precio unitario supera el tope del premio de fidelidad. */
const BIG = "Copa Mix";

/** Lee el resultado de una venta cobrada (diálogo "¡Venta registrada!") sin abrir la factura. */
async function readResult(page: Page, expectedTotal: number) {
  const dlg = dialog(page);
  await expect(dlg.getByText("¡Venta registrada!")).toBeVisible();
  const label = INVOICE_RE.exec(await dlg.innerText())?.[1];
  expect(label, "número de factura en el resultado").toBeTruthy();
  const paid = dlg.locator("dt", { hasText: "Total cobrado" }).locator("xpath=following-sibling::dd[1]");
  expect(parseMoney((await paid.textContent()) ?? "")).toBe(expectedTotal);
  return { label: label!, seq: Number(label!.slice(-9)) };
}

/** Pedido de `DISC` con un descuento manual ya aplicado y cobrado; devuelve la venta con la factura abierta. */
async function sellWithDiscount(
  page: Page,
  discount: { kind: "percent" | "amount"; text: string; reason: string },
  expectManual: (base: number) => number,
  pay: "efectivo" | "tarjeta",
): Promise<{ sale: Sale; manual: number }> {
  await openPos(page);
  const unit = await addToCart(page, DISC.name, DISC.qty);
  const subtotal = unit * DISC.qty;
  const promo = await cartCents(page, /^Promociones$/);
  const manual = expectManual(subtotal - promo);

  const form = await openDiscountForm(page);
  if (discount.kind === "amount") await form.locator("label").filter({ hasText: "Monto ($)" }).click();
  await form.getByLabel(discount.kind === "percent" ? "Porcentaje" : "Monto en dólares", { exact: true }).fill(discount.text);
  await form.getByLabel("Motivo").fill(discount.reason);
  await form.getByRole("button", { name: "Aplicar", exact: true }).click();
  await expect(form).toBeHidden();
  await expect(aside(page).getByRole("button", { name: new RegExp(`^Editar descuento: .*motivo ${escapeRe(discount.reason)}$`) })).toBeVisible();

  const totals = await checkCartTotals(page, subtotal, { manual });
  await openPayment(page, totals.total);
  await expect(dialog(page).locator("dt", { hasText: `Descuento manual (${discount.reason})` })).toBeVisible();
  if (pay === "efectivo") {
    await payCashExact(page);
  } else {
    await selectMethod(page, "Tarjeta");
    await dialog(page).getByLabel("Últimos 4 dígitos").fill(APPROVED_LAST4);
    await submitPayment(page).click();
  }
  await expect(dialog(page)).toContainText(`Descuento manual aplicado: −${fmtCents(manual)} (${discount.reason})`);
  const sale = await finishSale(page, DISC, unit, totals);
  const art = await checkInvoice(page, sale);
  await expect(art.locator("dt").filter({ hasText: /^Promociones$/ })).toBeVisible();
  const manualDt = art.locator("dt").filter({ hasText: /^Descuento manual/ });
  await expect(manualDt).toContainText(`(${discount.reason})`);
  expect(parseMoney((await manualDt.locator("xpath=following-sibling::dd[1]").textContent()) ?? "")).toBe(manual);
  return { sale, manual };
}

// ───────────── descuento manual ─────────────

test("p1) descuento manual %: el cajero no pasa el tope, el motivo es obligatorio y la factura muestra el descuento", async () => {
  const page = cajero.page;
  await openPos(page);
  const unit = await addToCart(page, DISC.name, DISC.qty);
  const subtotal = unit * DISC.qty;
  const cap = await readCapBps(page);
  expect(cap, "el cajero ve su tope en el botón de descuento").not.toBeNull();
  expect(cap!).toBeGreaterThan(0);
  cashierCap = cap!;
  const promo = await cartCents(page, /^Promociones$/);

  // Un punto porcentual por encima del tope: rechazado y el pedido no cambia.
  const form = await openDiscountForm(page);
  await form.getByLabel("Porcentaje", { exact: true }).fill(bpsText(cap! + 100));
  await form.getByLabel("Motivo").fill("Cliente frecuente E2E");
  await form.getByRole("button", { name: "Aplicar", exact: true }).click();
  await expect(form.getByRole("alert")).toContainText("máximo permitido al cajero");
  expect(await cartCents(page, /^Descuento manual$/)).toBe(0);

  // Dentro del tope pero sin motivo: rechazado.
  await form.getByLabel("Porcentaje", { exact: true }).fill(bpsText(cap!));
  await form.getByLabel("Motivo").fill("");
  await form.getByRole("button", { name: "Aplicar", exact: true }).click();
  await expect(form.getByRole("alert").filter({ hasText: "obligatorio" })).toBeVisible();
  expect(await cartCents(page, /^Descuento manual$/)).toBe(0);
  await form.getByRole("button", { name: "Cancelar" }).click();
  await expect(form).toBeHidden();

  // Exactamente el tope, con motivo: aplicado, cobrado y reflejado en la factura.
  const { sale, manual } = await sellWithDiscount(
    page,
    { kind: "percent", text: bpsText(cap!), reason: "Cliente frecuente E2E" },
    (base) => percentOf(base, cap!),
    "efectivo",
  );
  expect(manual).toBe(percentOf(subtotal - promo, cap!));
  expect(manual).toBeGreaterThan(0);
  const art = page.getByRole("article", { name: `Factura ${sale.label}` });
  await expect(art.locator("dt").filter({ hasText: /^Descuento manual/ })).toContainText(`${bpsText(cap!)} %`);
  sharedInvoice = { id: sale.invoiceId, label: sale.label };
});

test("p2) descuento manual $: el cajero no pasa el tope equivalente; dentro del tope se aplica", async () => {
  const page = cajero.page;
  await openPos(page);
  const unit = await addToCart(page, DISC.name, DISC.qty);
  const subtotal = unit * DISC.qty;
  const cap = (await readCapBps(page))!;
  const promo = await cartCents(page, /^Promociones$/);
  const base = subtotal - promo;
  const maxCents = Math.floor((cap * base) / 10000); // monto equivalente al tope, con enteros
  expect(maxCents).toBeGreaterThan(0);

  const form = await openDiscountForm(page);
  await form.locator("label").filter({ hasText: "Monto ($)" }).click();
  await form.getByLabel("Monto en dólares", { exact: true }).fill((Math.floor((maxCents + 1) / 100) + "." + String((maxCents + 1) % 100).padStart(2, "0")));
  await form.getByLabel("Motivo").fill("Promoción de mostrador E2E");
  await form.getByRole("button", { name: "Aplicar", exact: true }).click();
  await expect(form.getByRole("alert")).toContainText("máximo permitido al cajero");
  await form.getByRole("button", { name: "Cancelar" }).click();

  const amountText = `${Math.floor(maxCents / 100)}.${String(maxCents % 100).padStart(2, "0")}`;
  const { manual } = await sellWithDiscount(
    page,
    { kind: "amount", text: amountText, reason: "Promoción de mostrador E2E" },
    () => maxCents,
    "tarjeta",
  );
  expect(manual).toBe(maxCents);
});

test("p3) descuento manual del administrador: sin tope (supera el máximo del cajero)", async () => {
  const page = admin.page;
  await openPos(page);
  await expect(aside(page).getByRole("button", { name: /^Aplicar descuento/ })).toContainText("sin tope");
  expect(await readCapBps(page)).toBeNull();

  expect(cashierCap, "el tope del cajero se leyó en p1").toBeGreaterThan(0);
  const bps = cashierCap + 1500; // claramente por encima del tope del cajero
  const { sale, manual } = await sellWithDiscount(
    page,
    { kind: "percent", text: bpsText(bps), reason: "Cortesía de la gerencia E2E" },
    (base) => percentOf(base, bps),
    "efectivo",
  );
  expect(manual).toBeGreaterThan(0);
  expect(sale.totals.manual).toBe(manual);
});

// ───────────── factura: QR y ticket de 80 mm ─────────────

test("q) la factura trae el QR de demostración y el botón de ticket 80 mm", async () => {
  const page = cajero.page;
  await page.goto(`/panel/facturas/${sharedInvoice.id}`);
  const art = page.getByRole("article", { name: `Factura ${sharedInvoice.label}` });
  await expect(art).toBeVisible();

  const qr = art.getByRole("img", { name: new RegExp(`Código QR de demostración de la factura ${escapeRe(sharedInvoice.label)}`) });
  await expect(qr).toBeVisible();
  expect(await qr.evaluate((el) => el.tagName.toLowerCase())).toBe("svg");
  expect((await qr.locator("path").getAttribute("d"))?.length ?? 0).toBeGreaterThan(100); // módulos dibujados
  await expect(art.getByText("QR de demostración · escanéalo para verificar · sin validez tributaria")).toBeVisible();
  await expect(art).toContainText("Comprobante de demostración, sin validez tributaria.");

  // Ticket 80 mm: window.print se sustituye para registrar el formato sin abrir el diálogo del sistema.
  await page.evaluate(() => {
    const w = window as unknown as { __printed?: string };
    window.print = () => {
      w.__printed = document.documentElement.dataset.print ?? "a4";
    };
  });
  await expect(page.getByRole("button", { name: "Imprimir A4" })).toBeEnabled();
  await page.getByRole("button", { name: "Imprimir ticket 80 mm" }).click();
  expect(await page.evaluate(() => (window as unknown as { __printed?: string }).__printed)).toBe("ticket");
  expect(await page.evaluate(() => [...document.querySelectorAll("style")].some((s) => s.textContent?.includes("80mm")))).toBe(true);
});

// ───────────── PWA y API pública ─────────────

test("r) PWA: manifest, service worker y /offline responden 200", async () => {
  const api = await pwRequest.newContext({ baseURL: BASE_URL });
  try {
    const manifestRes = await api.get("/manifest.webmanifest");
    expect(manifestRes.status()).toBe(200);
    const manifest = (await manifestRes.json()) as { name: string; display: string; start_url: string; icons: { src: string; sizes: string; purpose?: string }[] };
    expect(manifest.name.length).toBeGreaterThan(0);
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url.startsWith("/")).toBe(true);
    const sizes = manifest.icons.map((i) => i.sizes);
    expect(sizes).toEqual(expect.arrayContaining(["192x192", "512x512"]));
    for (const icon of manifest.icons) expect((await api.get(icon.src)).status(), `ícono ${icon.src}`).toBe(200);

    const sw = await api.get("/sw.js");
    expect(sw.status()).toBe(200);
    expect(sw.headers()["content-type"]).toMatch(/javascript/);
    expect(await sw.text()).toContain("addEventListener");

    const offline = await api.get("/offline");
    expect(offline.status()).toBe(200);
    expect(offline.headers()["content-type"]).toMatch(/html/);
  } finally {
    await api.dispose();
  }
});

test("s) API pública: health, menú y promociones con la forma esperada y precios en centavos enteros", async () => {
  const api = await pwRequest.newContext({ baseURL: BASE_URL });
  try {
    const health = await api.get("/api/health");
    expect(health.status()).toBe(200);
    const h = (await health.json()) as { status: string; version: string; time: string; db: { ok: boolean; latencyMs: number } };
    expect(h.status).toBe("ok");
    expect(h.db.ok).toBe(true);
    expect(Number.isFinite(h.db.latencyMs)).toBe(true);
    expect(typeof h.version).toBe("string");
    expect(Number.isNaN(Date.parse(h.time))).toBe(false);

    const menuRes = await api.get("/api/public/menu");
    expect(menuRes.status()).toBe(200);
    expect(menuRes.headers()["content-type"]).toMatch(/json/);
    const menu = (await menuRes.json()) as {
      currency: string;
      categories: { id: string; name: string; kind: string; products: { id: string; name: string; description: string | null; priceCents: number; price: string; imageUrl: string | null }[] }[];
    };
    expect(menu.currency).toBe("USD");
    expect(menu.categories.length).toBeGreaterThan(0);
    const products = menu.categories.flatMap((c) => c.products);
    expect(products.length).toBeGreaterThan(0);
    for (const p of products) {
      expect(typeof p.id).toBe("string");
      expect(p.name.length).toBeGreaterThan(0);
      expect(Number.isInteger(p.priceCents), `${p.name}: priceCents entero`).toBe(true);
      expect(p.priceCents).toBeGreaterThan(0);
      expect(p.price, `${p.name}: precio formateado`).toBe(fmtCents(p.priceCents));
    }

    // El precio de la API es el mismo que cobra el POS.
    await openPos(cajero.page);
    for (const name of [products[0].name, products[Math.floor(products.length / 2)].name, products[products.length - 1].name]) {
      const apiPrice = products.find((p) => p.name === name)!.priceCents;
      const posLabel = (await productButton(cajero.page, name).getAttribute("aria-label")) ?? "";
      expect(parseMoney(posLabel), `precio de ${name} en el POS`).toBe(apiPrice);
    }

    const promoRes = await api.get("/api/public/promotions");
    expect(promoRes.status()).toBe(200);
    const promos = (await promoRes.json()) as {
      currency: string;
      promotions: { id: string; name: string; kind: "percent" | "fixed"; value: number; valueLabel: string; scope: string; endsAt: string | null }[];
    };
    expect(promos.currency).toBe("USD");
    expect(promos.promotions.length).toBeGreaterThan(0);
    for (const p of promos.promotions) {
      expect(Number.isInteger(p.value), `${p.name}: value entero`).toBe(true);
      expect(p.value).toBeGreaterThan(0);
      if (p.kind === "percent") {
        expect(p.value).toBeLessThanOrEqual(100);
        expect(p.valueLabel).toBe(`${p.value} %`);
      } else {
        expect(p.valueLabel).toBe(fmtCents(p.value)); // centavos enteros
      }
      if (p.endsAt !== null) expect(Number.isNaN(Date.parse(p.endsAt))).toBe(false);
    }
    // Las promociones de la API son las que muestra el sitio.
    await cajero.page.goto("/");
    for (const p of promos.promotions) await expect(cajero.page.locator("#promociones")).toContainText(p.name);
  } finally {
    await api.dispose();
  }
});

// ───────────── programa de puntos ─────────────

const customer = (() => {
  const doc = `19${String(Date.now()).slice(-8)}`; // cédula ficticia de 10 dígitos, distinta en cada corrida
  return { doc, name: `Cliente E2E Fidelidad ${doc.slice(-4)} (ficticio)` };
})();
let every = 0;
let capCents = 0;
const loyaltySeqs: number[] = [];
let redeemSale: { label: string; id: string; seq: number };

const loyaltyCard = (page: Page) => aside(page).getByRole("region", { name: "Programa de puntos" });

test("t1) puntos: cliente nuevo por la UI y 10 compras (efectivo, 1 producto barato) suman de a una hasta 10 de 10", async () => {
  test.setTimeout(900_000);
  const page = cajero.page;
  await openPos(page);
  await createCustomerInPos(page, customer.doc, customer.name);
  const progress = loyaltyCard(page).getByText(/\d+ de \d+ compras/).first();
  await expect(progress).toBeVisible();
  const m = /(\d+) de (\d+) compras/.exec((await progress.textContent()) ?? "")!;
  expect(Number(m[1])).toBe(0); // cliente nuevo: sin compras
  every = Number(m[2]);
  expect(every).toBeGreaterThanOrEqual(2);

  for (let i = 1; i <= every; i++) {
    if (i > 1) await selectCustomer(page, customer.doc, customer.name);
    await expect(loyaltyCard(page)).toContainText(`${i - 1} de ${every} compras`);
    const unit = await addToCart(page, CHEAP, 1);
    const totals = await checkCartTotals(page, unit);
    await openPayment(page, totals.total);
    await payCashExact(page);
    const { seq } = await readResult(page, totals.total);
    loyaltySeqs.push(seq);
    if (i < every) {
      await expect(dialog(page).getByText(`Suma 1 compra: ahora ${i} de ${every}`)).toBeVisible();
    } else {
      await expect(dialog(page).getByText("¡Ganó un helado gratis para su próxima compra!")).toBeVisible();
    }
    await dialog(page).getByRole("button", { name: "Nueva venta" }).click();
    await expect(dialog(page)).toBeHidden();
  }
  // Compras seguidas del mismo cajero: números de factura consecutivos (cada compra consume uno).
  for (let i = 1; i < loyaltySeqs.length; i++) expect(loyaltySeqs[i]).toBeGreaterThan(loyaltySeqs[i - 1]);
});

test("t2) puntos: 10 de 10 con premio disponible; el Consumidor final no acumula ni canjea", async () => {
  const page = cajero.page;
  await openPos(page);
  await selectCustomer(page, customer.doc, customer.name);
  const card = loyaltyCard(page);
  await expect(card).toContainText(`${every} de ${every} compras`);
  await expect(card.getByRole("progressbar", { name: "Compras para el helado gratis" })).toHaveAttribute("aria-valuenow", String(every));
  await expect(card.getByText("¡Tiene un helado gratis para canjear!")).toBeVisible();
  await expect(card.getByRole("button", { name: "Canjear helado gratis" })).toBeDisabled(); // sin línea elegible en el pedido

  // Consumidor final: sin tarjeta de progreso, sin canje y sin suma de compras.
  const dlg = await openCustomerDialog(page);
  await dlg.getByRole("button", { name: "Usar Consumidor final" }).click();
  await expect(dlg).toBeHidden();
  await expect(aside(page).getByText("Consumidor final", { exact: true })).toBeVisible();
  await expect(aside(page).getByText("Identifica al cliente para acumular puntos")).toBeVisible();
  await expect(aside(page).getByRole("button", { name: "Canjear helado gratis" })).toHaveCount(0);
  await expect(aside(page).getByRole("region", { name: "Programa de puntos" })).toHaveCount(0);
  const unit = await addToCart(page, CHEAP, 1);
  const totals = await checkCartTotals(page, unit);
  await openPayment(page, totals.total);
  await payCashExact(page);
  await readResult(page, totals.total);
  await expect(dialog(page).getByText(/Suma 1 compra/)).toHaveCount(0);
  await expect(dialog(page).getByText(/Ganó un helado gratis/)).toHaveCount(0);
  await dialog(page).getByRole("button", { name: "Nueva venta" }).click();

  // La compra a Consumidor final no tocó el progreso del cliente.
  await selectCustomer(page, customer.doc, customer.name);
  await expect(loyaltyCard(page)).toContainText(`${every} de ${every} compras`);
});

test("t3) puntos: canje de un helado gratis con tope; totales al centavo y factura con 'Premio de fidelidad'", async () => {
  const page = cajero.page;
  await openPos(page);
  await selectCustomer(page, customer.doc, customer.name);
  const unit = await addToCart(page, BIG, 1);
  await aside(page).getByRole("button", { name: "Canjear helado gratis" }).click();
  const redeem = page.getByRole("dialog", { name: "Canjear helado gratis" });
  await expect(redeem).toBeVisible();
  capCents = parseMoney((await redeem.locator("p", { hasText: /^Elija la línea del pedido/ }).textContent()) ?? "");
  expect(unit, "el producto elegido cuesta más que el tope: el premio se acota").toBeGreaterThan(capCents);
  const promo = await cartCents(page, /^Promociones$/);
  const net = unit - promo;
  const reward = Math.min(net, capCents); // neto unitario (qty 1) o tope
  const option = redeem.getByRole("button", { name: new RegExp(`^${escapeRe(BIG)}`) });
  await expect(option).toContainText(`−${fmtCents(reward)}`);
  await option.click();
  await expect(aside(page).getByText(new RegExp(`Premio de fidelidad −${escapeRe(fmtCents(reward))}`)).first()).toBeVisible();

  const totals = await checkCartTotals(page, unit, { loyalty: reward });
  expect(totals.total).toBe(net - reward + taxOf(net - reward));
  await openPayment(page, totals.total);
  await expect(dialog(page).locator("dt", { hasText: "Premio de fidelidad (helado gratis)" })).toBeVisible();
  await payCashExact(page);
  const sale = await finishSale(page, { name: BIG, qty: 1 }, unit, totals);
  redeemSale = { label: sale.label, id: sale.invoiceId, seq: sale.seq };

  const art = await checkInvoice(page, sale);
  const rewardDt = art.locator("dt").filter({ hasText: "Premio de fidelidad (helado gratis)" });
  await expect(rewardDt).toBeVisible();
  expect(parseMoney((await rewardDt.locator("xpath=following-sibling::dd[1]").textContent()) ?? "")).toBe(reward);
  await expect(art.locator("tbody tr").first()).toContainText("1 gratis · premio de fidelidad");

  // Con la compra del canje el cliente queda en 1 de N y sin premio disponible.
  await openPos(page);
  await selectCustomer(page, customer.doc, customer.name);
  await expect(loyaltyCard(page)).toContainText(`1 de ${every} compras`);
  await addToCart(page, CHEAP, 1);
  await expect(aside(page).getByRole("button", { name: "Canjear helado gratis" })).toHaveCount(0);
});

test("t4) puntos: anular la venta del canje libera el premio y la saca de cocina", async () => {
  const page = admin.page;
  await page.goto(`/panel/facturas/${redeemSale.id}`);
  await expect(page.getByRole("article", { name: `Factura ${redeemSale.label}` })).toContainText("Emitida");
  await page.getByRole("button", { name: "Anular factura" }).click();
  const dlg = page.getByRole("dialog", { name: `Anular factura ${redeemSale.label}` });
  await dlg.getByLabel("Motivo de la anulación (obligatorio)").fill("Prueba E2E: anular el canje libera el premio");
  await dlg.getByRole("button", { name: "Anular y devolver stock" }).click();
  await expect(page.getByRole("article", { name: `Factura ${redeemSale.label}` })).toContainText("Anulada");

  // Cocina: la venta anulada ya no está en el tablero.
  await page.goto("/panel/cocina");
  await expect(page.getByRole("heading", { name: "Cocina", level: 1 })).toBeVisible();
  await expect(page.locator("li[data-status]").filter({ hasText: new RegExp(`#${redeemSale.seq}(?!\\d)`) })).toHaveCount(0);

  // El cliente recupera su premio: vuelve a 10 de 10 y puede canjear otra vez.
  await openPos(cajero.page);
  await selectCustomer(cajero.page, customer.doc, customer.name);
  await expect(loyaltyCard(cajero.page)).toContainText(`${every} de ${every} compras`);
  await expect(loyaltyCard(cajero.page).getByText("¡Tiene un helado gratis para canjear!")).toBeVisible();
  await addToCart(cajero.page, CHEAP, 1);
  await expect(aside(cajero.page).getByRole("button", { name: "Canjear helado gratis" })).toBeEnabled();
});

// ───────────── sugerencia de reposición ─────────────

test("u) inventario: tras consumir un insumo bajo el mínimo aparece su reposición sugerida (múltiplo del paso y ≥ lo que falta)", async () => {
  const page = admin.page;
  const supply = "Café";
  const product = "Café";
  // Receta en solo lectura (vista del cajero): la vista de edición del admin tiene otra estructura.
  const recipe = await readRecipe(cajero.page, product);
  expect(recipe[supply], "la receta del Café consume Café").toBeGreaterThan(0);
  const before = await readStock(page);
  await page.goto("/panel/inventario");
  const supplies = page.getByRole("table", { name: "Insumos con su stock actual y mínimo" });
  const minOf = async () => intOf(await supplies.locator("tbody tr").filter({ has: page.getByRole("rowheader", { name: supply, exact: true }) }).locator("td").nth(1).innerText());
  const min = await minOf();

  // Si el insumo no está bajo el mínimo, un ajuste de conteo lo deja en el mínimo (y se restaura al final).
  let adjusted = false;
  const adjustTo = async (qty: number, reason: string) => {
    await page.goto("/panel/inventario");
    await page.getByRole("button", { name: `Ajustar stock de ${supply}`, exact: true }).first().click();
    const dlg = page.getByRole("dialog", { name: "Ajustar stock" });
    await dlg.locator("label").filter({ hasText: "Contar: indicar el stock real" }).click();
    await dlg.getByLabel(/^Stock real contado/).fill(String(qty));
    await dlg.getByLabel("Motivo (obligatorio)").fill(reason);
    await dlg.getByRole("button", { name: "Guardar ajuste" }).click();
    await expect(dlg).toBeHidden();
  };
  if (before[supply] > min) {
    await adjustTo(min, "Prueba E2E: conteo para la sugerencia de reposición");
    adjusted = true;
  }
  const stockBefore = adjusted ? min : before[supply];

  // Consumo real: una venta de Café (descuenta su receta) por el cajero.
  const cash = cajero.page;
  await openPos(cash);
  const unit = await addToCart(cash, product, 1);
  const totals = await checkCartTotals(cash, unit);
  await openPayment(cash, totals.total);
  await payCashExact(cash);
  await readResult(cash, totals.total);
  await dialog(cash).getByRole("button", { name: "Nueva venta" }).click();
  const stockAfter = stockBefore - recipe[supply];

  try {
    await page.goto("/panel/inventario");
    expect((await readStock(page))[supply]).toBe(stockAfter);
    const card = page.getByRole("region", { name: "Sugerencia de reposición" });
    await expect(card).toBeVisible();
    const table = card.getByRole("table", { name: "Insumos a reponer con su cobertura y cantidad sugerida" });
    const row = table.locator("tbody tr").filter({ has: page.getByRole("rowheader", { name: new RegExp(`^${escapeRe(supply)}`) }) });
    await expect(row).toHaveCount(1);
    const cells = row.locator("td");
    expect(intOf(await cells.nth(0).innerText())).toBe(stockAfter);
    const suggested = intOf(await cells.nth(2).innerText());
    const STEP_G = 500; // paso de compra de los insumos en gramos
    expect(suggested).toBeGreaterThan(0);
    expect(suggested % STEP_G).toBe(0);
    // sugerido = objetivo (consumo de N días + mínimo) − stock, redondeado arriba: nunca menos que lo que falta para el mínimo.
    expect(suggested).toBeGreaterThanOrEqual(Math.ceil(Math.max(min - stockAfter, 1) / STEP_G) * STEP_G);

    // El Resumen avisa con el mismo conteo de insumos a reponer.
    const rows = await table.locator("tbody tr").count();
    await page.goto("/panel?periodo=7dias");
    await expect(page.getByRole("status").filter({ hasText: /necesit\w+ reposición según el consumo reciente/ })).toContainText(String(rows));
  } finally {
    if (adjusted) await adjustTo(before[supply] - recipe[supply], "Prueba E2E: restaurar el stock tras la sugerencia");
  }
});

// ───────────── Helado del día ─────────────

test("v) 'Helado del día': el chip del sitio coincide con el Resumen (si hay ventas de sabores)", async ({}, testInfo) => {
  const page = admin.page;
  await page.goto("/panel?periodo=7dias");
  const note = page.getByText(/Helado del día \(últimos 7 días\):/);
  const hasFlavorSales = (await note.count()) > 0;
  if (!hasFlavorSales) {
    testInfo.annotations.push({ type: "nota", description: "El Resumen no muestra 'Helado del día': no hay ventas de sabores en 7 días." });
    return;
  }
  const winner = ((await note.locator("strong").textContent()) ?? "").trim();
  expect(winner.length).toBeGreaterThan(0);

  // El sitio público es de caché corta: se consulta hasta ver el chip; si no aparece, se anota (no falla).
  const pub = cajero.page;
  let seen: string | null = null;
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    await pub.goto("/");
    const chip = pub.getByText(/Helado del día:/);
    if ((await chip.count()) > 0) {
      seen = ((await chip.first().textContent()) ?? "").replace(/^.*Helado del día:\s*/, "").trim();
      if (seen === winner) break;
    }
    await pub.waitForTimeout(5_000);
  }
  testInfo.annotations.push({ type: "helado-del-dia", description: `Resumen: ${winner}; sitio: ${seen ?? "sin chip"}` });
  expect.soft(seen, "el chip del sitio muestra el mismo sabor que el Resumen").toBe(winner);
});

// ───────────── integridad de la base ─────────────

test("w) pnpm db:verify contra la base real termina con código 0 (10 reglas)", async () => {
  test.setTimeout(180_000);
  let out = "";
  try {
    out = execSync("pnpm -s db:verify", { encoding: "utf8", timeout: 150_000, stdio: ["ignore", "pipe", "pipe"] });
  } catch (e) {
    const err = e as { status?: number; stdout?: string; stderr?: string };
    throw new Error(`db:verify salió con código ${err.status}\n${err.stdout ?? ""}\n${err.stderr ?? ""}`);
  }
  expect(out).toMatch(/Integridad OK \(\d+ reglas\)/);
  expect(out).not.toContain("✘");
});
