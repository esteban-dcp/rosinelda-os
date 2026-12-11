/**
 * E2E de la Fase 1 de las bases del concurso, contra el entorno de producción (o E2E_BASE_URL).
 *
 * Es UNA secuencia (modo serial, 1 worker): cada caso deja el estado que el siguiente espera.
 * Las aserciones usan valores calculados del estado real (precios del POS, recetas y stock leídos
 * de la UI, IVA del 15 % calculado aparte con aritmética entera half-up), no números fijos.
 * Cada venta crea datos reales: ejecutar solo contra una base de demostración y después
 * restaurarla con `pnpm db:seed --reset`.
 */
import { expect, request as pwRequest, test, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { BASE_URL } from "./base-url";

// ───────────── constantes del dominio (bases del concurso / docs/DEMO_CREDENTIALS.md) ─────────────

const ADMIN = {
  email: process.env.E2E_ADMIN_EMAIL ?? "admin@rosinelda.test",
  password: process.env.E2E_ADMIN_PASSWORD ?? "Rosi-Admin-Paila#2026",
};
const CAJERO = {
  email: process.env.E2E_CAJERO_EMAIL ?? "cajero@rosinelda.test",
  password: process.env.E2E_CAJERO_PASSWORD ?? "Rosi-Caja-Paila#2026",
};
/** IVA de las bases: 15 % = 1500 puntos básicos. */
const IVA_BPS = 1500;
const REJECT_LAST4 = "0000";
const APPROVED_LAST4 = "4242";
const INVOICE_RE = /\b(\d{3}-\d{3}-\d{9})\b/;

// Productos de prueba (Sabores: sin promoción propia; la promo, si hubiera, se lee del carrito).
const P_CASH = { name: "Mora", qty: 2 };
const P_REJECT = { name: "Taxo", qty: 1 };
const P_CARD = { name: "Coco", qty: 1 };
const P_TRANSFER = { name: "Chocolate", qty: 3 };
const P_LOW = "Café"; // su insumo Café está bajo el mínimo
const P_OUT = "Helados de palo"; // su insumo Palitos está en 0

// ───────────── utilidades puras ─────────────

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** "$1.234,50" / "−$0,50" -> centavos (valor absoluto). */
function parseMoney(text: string): number {
  const m = /\$\s*([\d.]+),(\d{2})/.exec(text);
  if (!m) throw new Error(`No es un monto: "${text}"`);
  return Number(m[1].replace(/\./g, "")) * 100 + Number(m[2]);
}

/** Centavos -> "12.34" (valor para un <input>). */
const toInput = (cents: number) => `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
/** Centavos -> "12,34" (formato del campo de precio del catálogo). */
const toComma = (cents: number) => toInput(cents).replace(".", ",");

/** Oráculo independiente de la app: IVA = base × bps / 10000, half-up, con enteros. */
const taxOf = (baseCents: number) => Math.floor((baseCents * IVA_BPS + 5000) / 10000);

const intOf = (text: string) => Number(/-?[\d.]+/.exec(text)![0].replace(/\./g, ""));

type Stock = Record<string, number>;
type Recipe = Record<string, number>;

function applyRecipe(stock: Stock, recipe: Recipe, units: number, sign: 1 | -1): Stock {
  const next = { ...stock };
  for (const [supply, qty] of Object.entries(recipe)) {
    if (!(supply in next)) throw new Error(`Insumo desconocido en la receta: ${supply}`);
    next[supply] += sign * qty * units;
  }
  return next;
}

// ───────────── actores (un contexto por rol; la traza la gestiona el runner) ─────────────

type Actor = { ctx: BrowserContext; page: Page };

async function newActor(browser: Browser): Promise<Actor> {
  const ctx = await browser.newContext({
    baseURL: BASE_URL,
    viewport: { width: 1280, height: 900 },
    locale: "es-EC",
    timezoneId: "America/Guayaquil",
  });
  ctx.setDefaultTimeout(30_000);
  ctx.setDefaultNavigationTimeout(45_000);
  return { ctx, page: await ctx.newPage() };
}

async function login(page: Page, who: { email: string; password: string }) {
  await page.goto("/login");
  await page.getByLabel("Correo").fill(who.email);
  await page.getByLabel("Contraseña").fill(who.password);
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
  await page.waitForURL(/\/panel\/?$/);
}

// ───────────── lecturas de la UI ─────────────

/** Stock de todos los insumos desde /panel/inventario (tabla de insumos). */
async function readStock(page: Page): Promise<Stock> {
  await page.goto("/panel/inventario");
  const table = page.getByRole("table", { name: "Insumos con su stock actual y mínimo" });
  await expect(table.locator("tbody tr").first()).toBeVisible();
  const rows = await table
    .locator("tbody tr")
    .evaluateAll((trs) =>
      trs.map((tr) => [tr.querySelector("th")?.textContent?.trim() ?? "", tr.querySelector("td")?.textContent?.trim() ?? ""]),
    );
  expect(rows.length).toBeGreaterThan(0);
  return Object.fromEntries(rows.map(([name, qty]) => [name, intOf(qty)]));
}

/** Receta de un producto (insumo -> cantidad por unidad) desde la pestaña Recetas, en solo lectura. */
async function readRecipe(page: Page, product: string): Promise<Recipe> {
  await page.goto("/panel/inventario?tab=recetas");
  const nav = page.getByRole("navigation", { name: "Productos" });
  await expect(nav.getByRole("link").first()).toBeVisible();
  const href = await nav.locator("a").evaluateAll(
    (links, name) => links.find((a) => a.querySelector("span")?.firstChild?.textContent?.trim() === name)?.getAttribute("href") ?? null,
    product,
  );
  expect(href, `receta de ${product} en la lista de productos`).not.toBeNull();
  await page.goto(href!);
  const items = page.locator('section[aria-label="Recetas"] > div').last().locator("ul > li");
  await expect(items.first()).toBeVisible();
  const rows = await items.evaluateAll((lis) => lis.map((li) => [li.children[0]?.textContent?.trim() ?? "", li.children[1]?.textContent?.trim() ?? ""]));
  return Object.fromEntries(rows.map(([name, qty]) => [name, intOf(qty)]));
}

async function invoiceCount(page: Page): Promise<number> {
  await page.goto("/panel/facturas");
  const summary = page.getByText(/\d+ facturas? · página \d+ de \d+/);
  const empty = page.getByText("Aún no hay facturas");
  await expect(summary.or(empty)).toBeVisible();
  if (await empty.isVisible()) return 0;
  return intOf(await summary.innerText());
}

async function publicPrice(page: Page, product: string): Promise<number> {
  await page.goto("/");
  const heading = page.getByRole("heading", { name: product, exact: true, level: 4 });
  await expect(page.locator("#menu").getByRole("heading", { name: product, exact: true, level: 4 })).toBeAttached();
  const item = page.locator("#menu li").filter({ has: heading });
  return parseMoney((await item.locator(".price > .sr-only").first().textContent()) ?? "");
}

// ───────────── POS ─────────────

const aside = (page: Page) => page.getByRole("complementary", { name: "Pedido actual" });
const dialog = (page: Page) => page.getByRole("dialog", { name: "Cobrar pedido" });

async function openPos(page: Page) {
  await page.goto("/panel/pos");
  await expect(page.getByRole("heading", { name: "Punto de venta" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Agregar / }).first()).toBeVisible();
}

const productButton = (page: Page, name: string) => page.getByRole("button", { name: new RegExp(`^Agregar ${escapeRe(name)}, `) });

/** Agrega `qty` unidades y devuelve el precio unitario (en centavos) que muestra el POS. */
async function addToCart(page: Page, name: string, qty: number): Promise<number> {
  const btn = productButton(page, name);
  const unit = parseMoney((await btn.getAttribute("aria-label")) ?? "");
  const counter = aside(page).getByRole("group", { name: `Cantidad de ${name}`, exact: true }).locator("span");
  for (let i = 1; i <= qty; i++) {
    await btn.click();
    await expect(counter).toHaveText(String(i));
  }
  return unit;
}

/** Valor (centavos) de una fila del resumen del pedido (lee el texto accesible, no la cifra animada). */
async function cartCents(page: Page, label: RegExp): Promise<number> {
  const dd = aside(page).locator("dt").filter({ hasText: label }).locator("xpath=following-sibling::dd[1]");
  return parseMoney((await dd.locator(".sr-only").textContent()) ?? "");
}

type Totals = { subtotal: number; discount: number; tax: number; total: number };

/** Comprueba el resumen del pedido contra el oráculo; el descuento (promo vigente) se lee de la UI. */
async function checkCartTotals(page: Page, subtotal: number): Promise<Totals> {
  await expect.poll(() => cartCents(page, /^Subtotal$/)).toBe(subtotal);
  const discount = await cartCents(page, /^Descuento$/);
  expect(discount).toBeLessThanOrEqual(subtotal);
  const tax = taxOf(subtotal - discount);
  const total = subtotal - discount + tax;
  await expect.poll(() => cartCents(page, /^IVA/)).toBe(tax);
  await expect.poll(() => cartCents(page, /^Total$/)).toBe(total);
  await expect(aside(page).locator("dt").filter({ hasText: /^IVA/ })).toContainText("15 %");
  return { subtotal, discount, tax, total };
}

async function openPayment(page: Page, total: number) {
  await aside(page).getByRole("button", { name: /^Cobrar \$/ }).click();
  await expect(dialog(page)).toBeVisible();
  const shown = dialog(page).locator("p", { hasText: "Total a cobrar" }).locator("span[data-num]");
  await expect.poll(async () => parseMoney((await shown.textContent()) ?? "")).toBe(total);
}

async function selectMethod(page: Page, label: "Efectivo" | "Tarjeta" | "Transferencia") {
  await dialog(page).locator("label").filter({ hasText: new RegExp(`^${label}$`) }).click();
  await expect(dialog(page).getByRole("radio", { name: label })).toBeChecked();
}

const submitPayment = (page: Page) => dialog(page).getByRole("button", { name: /^Cobrar \$/ });

type Sale = { label: string; seq: number; invoiceId: string; totals: Totals; unit: number; qty: number; name: string; change?: number };

/** Con la venta ya cobrada (diálogo en "¡Venta registrada!"): lee y valida el resultado y abre la factura. */
async function finishSale(page: Page, line: { name: string; qty: number }, unit: number, totals: Totals): Promise<Sale> {
  const dlg = dialog(page);
  await expect(dlg.getByText("¡Venta registrada!")).toBeVisible();
  const label = INVOICE_RE.exec(await dlg.innerText())?.[1];
  expect(label, "número de factura en el resultado de la venta").toBeTruthy();
  const paid = dlg.locator("dt", { hasText: "Total cobrado" }).locator("xpath=following-sibling::dd[1]");
  expect(parseMoney((await paid.textContent()) ?? "")).toBe(totals.total);
  const changeDd = dlg.locator("dt", { hasText: "Vuelto" }).locator("xpath=following-sibling::dd[1]");
  const change = (await changeDd.count()) ? parseMoney((await changeDd.textContent()) ?? "") : undefined;

  await dlg.getByRole("link", { name: "Ver / imprimir factura" }).click();
  await page.waitForURL(/\/panel\/facturas\/[^/]+$/);
  const invoiceId = new URL(page.url()).pathname.split("/").pop()!;
  const seq = Number(label!.slice(-9));
  return { label: label!, seq, invoiceId, totals, unit, qty: line.qty, name: line.name, change };
}

/** Valida la factura abierta contra la venta: líneas, subtotal, IVA 15 %, total y estado. */
async function checkInvoice(page: Page, sale: Sale): Promise<Locator> {
  const art = page.getByRole("article", { name: `Factura ${sale.label}` });
  await expect(art).toBeVisible();
  const dd = (label: RegExp) => art.locator("dt").filter({ hasText: label }).locator("xpath=following-sibling::dd[1]");
  const money = async (label: RegExp) => parseMoney((await dd(label).textContent()) ?? "");

  const row = art.locator("tbody tr");
  await expect(row).toHaveCount(1);
  const cells = row.locator("td");
  await expect(cells.nth(0)).toHaveText(String(sale.qty));
  await expect(cells.nth(1)).toHaveText(sale.name);
  expect(parseMoney((await cells.nth(2).textContent()) ?? "")).toBe(sale.unit);

  expect(await money(/^Subtotal$/)).toBe(sale.totals.subtotal);
  expect(sale.totals.subtotal).toBe(sale.unit * sale.qty);
  expect(await money(/^Base imponible$/)).toBe(sale.totals.subtotal - sale.totals.discount);
  await expect(art.locator("dt").filter({ hasText: /^IVA/ })).toHaveText("IVA 15 %");
  expect(await money(/^IVA/)).toBe(taxOf(sale.totals.subtotal - sale.totals.discount));
  expect(await money(/^IVA/)).toBe(sale.totals.tax);
  expect(await money(/^TOTAL$/)).toBe(sale.totals.total);
  return art;
}

// ───────────── estado compartido entre casos ─────────────

test.describe.configure({ mode: "serial" });

let cajero: Actor;
let admin: Actor;
let publicPage: Page;
const publicPrices: Record<string, number> = {};
const recipes = new Map<string, Recipe>();
/** Modelo del stock esperado: se actualiza tras cada venta/anulación y se compara con la UI. */
let stockModel: Stock = {};
let invoicesAtStart = 0;
/** Facturas creadas por esta suite, en orden de creación. */
const created: Sale[] = [];
let cashSale: Sale;

test.beforeAll(async ({ browser }) => {
  cajero = await newActor(browser);
  admin = await newActor(browser);
  publicPage = await admin.ctx.newPage(); // sin sesión propia: el sitio público no la necesita
});

test.afterAll(async () => {
  await cajero?.ctx.close();
  await admin?.ctx.close();
});

// ───────────── (a) sitio público ─────────────

test("a) el sitio público carga con productos y promociones reales", async () => {
  const page = publicPage;
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /La\s+carta/ })).toBeVisible();

  const products = page.locator("#menu h4");
  await expect(products.first()).toBeAttached();
  expect(await products.count()).toBeGreaterThan(0);

  // Fotos reales: al menos una imagen de la carta termina de cargar.
  const photo = page.locator("#menu img").first();
  await photo.scrollIntoViewIfNeeded();
  await expect.poll(() => photo.evaluate((el) => (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth > 0)).toBe(true);

  // Promociones vigentes: sección con al menos un cupón y su descuento.
  const promos = page.locator("#promociones");
  await expect(promos.getByRole("heading", { name: "Promos de hoy" })).toBeVisible();
  expect(await promos.locator("h3").count()).toBeGreaterThan(0);
  await expect(promos.locator("p", { hasText: "Descuento:" }).first()).toBeVisible();

  // Precio público de cada producto que se venderá luego (se cruza con el POS).
  for (const name of [P_CASH.name, P_REJECT.name, P_CARD.name, P_TRANSFER.name, P_LOW]) {
    publicPrices[name] = await publicPrice(page, name);
    expect(publicPrices[name]).toBeGreaterThan(0);
  }
});

// ───────────── (b) cajero entra ─────────────

test("b) el cajero inicia sesión y ve su menú", async () => {
  const page = cajero.page;
  await login(page, CAJERO);
  await expect(page).toHaveURL(/\/panel\/?$/);
  const nav = page.getByRole("navigation", { name: "Principal" }).first();
  await expect(nav.getByRole("link", { name: "Punto de venta" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Facturas" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Ajustes" })).toHaveCount(0);
});

// ───────────── (c) venta en efectivo con vuelto ─────────────

test("c) venta en efectivo: vuelto correcto, factura numerada, IVA 15 % y stock según receta", async () => {
  const page = cajero.page;
  invoicesAtStart = await invoiceCount(page);
  stockModel = await readStock(page);
  for (const name of [P_CASH.name, P_REJECT.name, P_CARD.name, P_TRANSFER.name, P_LOW]) recipes.set(name, await readRecipe(page, name));
  expect(Object.keys(recipes.get(P_CASH.name)!).length).toBeGreaterThan(0);

  await openPos(page);
  const unit = await addToCart(page, P_CASH.name, P_CASH.qty);
  expect(unit, "el POS muestra el mismo precio que el sitio público").toBe(publicPrices[P_CASH.name]);
  const totals = await checkCartTotals(page, unit * P_CASH.qty);

  await openPayment(page, totals.total);
  await selectMethod(page, "Efectivo");
  const received = totals.total + 1000; // billete de más: vuelto esperado = recibido − total
  const expectedChange = received - totals.total;
  await dialog(page).getByLabel("Efectivo recibido").fill(toInput(received));
  const preview = dialog(page).locator("span", { hasText: /^Vuelto:/ }).locator(".sr-only");
  await expect.poll(async () => parseMoney((await preview.textContent()) ?? "")).toBe(expectedChange);
  await submitPayment(page).click();

  const sale = await finishSale(page, P_CASH, unit, totals);
  expect(sale.change).toBe(expectedChange);
  const art = await checkInvoice(page, sale);
  await expect(art).toContainText("Emitida");
  const payment = art.locator("section", { hasText: "Forma de pago" });
  await expect(payment).toContainText("Efectivo");
  const cash = /Recibido\s+(\$[\d.,]+)\s+·\s+Vuelto\s+(\$[\d.,]+)/.exec((await payment.textContent()) ?? "");
  expect(cash, "recibido y vuelto en la factura").not.toBeNull();
  expect(parseMoney(cash![1])).toBe(received);
  expect(parseMoney(cash![2])).toBe(expectedChange);
  expect(parseMoney((await payment.textContent()) ?? "")).toBe(totals.total);
  created.push(sale);
  cashSale = sale;

  // Stock: solo cambian los insumos de la receta, exactamente receta × unidades.
  stockModel = applyRecipe(stockModel, recipes.get(P_CASH.name)!, P_CASH.qty, -1);
  expect(await readStock(page)).toEqual(stockModel);
});

// ───────────── (d) tarjeta rechazada ─────────────

test("d) tarjeta terminada en 0000: rechazada, no cierra la venta ni descuenta stock, el intento queda guardado", async () => {
  const page = cajero.page;
  const invoicesBefore = await invoiceCount(page);

  await openPos(page);
  const unit = await addToCart(page, P_REJECT.name, P_REJECT.qty);
  const totals = await checkCartTotals(page, unit * P_REJECT.qty);
  await openPayment(page, totals.total);
  await selectMethod(page, "Tarjeta");
  await expect(dialog(page).getByText(`terminadas en ${REJECT_LAST4}`)).toBeVisible(); // la regla de demo viene de los ajustes
  await dialog(page).getByLabel("Últimos 4 dígitos").fill(REJECT_LAST4);
  await submitPayment(page).click();

  const alert = dialog(page).getByRole("alert");
  await expect(alert).toContainText("Pago rechazado");
  await expect(dialog(page)).toContainText("No se cerró la venta");
  await expect(dialog(page)).toContainText("El intento quedó guardado");
  await expect(dialog(page).getByText("¡Venta registrada!")).toHaveCount(0);

  // El pedido se conserva para probar otro método.
  await dialog(page).getByRole("button", { name: "Volver al pedido" }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(aside(page).getByRole("group", { name: `Cantidad de ${P_REJECT.name}`, exact: true })).toContainText(String(P_REJECT.qty));

  // Sin venta, sin factura y sin cambios de stock.
  expect(await readStock(page)).toEqual(stockModel);
  expect(await invoiceCount(page)).toBe(invoicesBefore);
});

// ───────────── (e) tarjeta válida ─────────────

test("e) tarjeta válida aprueba y descuenta stock", async () => {
  const page = cajero.page;
  await openPos(page);
  const unit = await addToCart(page, P_CARD.name, P_CARD.qty);
  expect(unit).toBe(publicPrices[P_CARD.name]);
  const totals = await checkCartTotals(page, unit * P_CARD.qty);
  await openPayment(page, totals.total);
  await selectMethod(page, "Tarjeta");
  await dialog(page).getByLabel("Últimos 4 dígitos").fill(APPROVED_LAST4);
  await submitPayment(page).click();

  const sale = await finishSale(page, P_CARD, unit, totals);
  expect(sale.change).toBeUndefined(); // el vuelto solo aplica a efectivo
  const art = await checkInvoice(page, sale);
  await expect(art.locator("section", { hasText: "Forma de pago" })).toContainText(`Tarjeta ····${APPROVED_LAST4}`);
  created.push(sale);

  stockModel = applyRecipe(stockModel, recipes.get(P_CARD.name)!, P_CARD.qty, -1);
  expect(await readStock(page)).toEqual(stockModel);
});

// ───────────── (f) transferencia con referencia ─────────────

test("f) transferencia con referencia: sin confirmar queda pendiente; confirmada cierra la venta", async () => {
  const page = cajero.page;
  const reference = `TRF-E2E-${Date.now()}`;
  await openPos(page);
  const unit = await addToCart(page, P_TRANSFER.name, P_TRANSFER.qty);
  expect(unit).toBe(publicPrices[P_TRANSFER.name]);
  const totals = await checkCartTotals(page, unit * P_TRANSFER.qty);
  await openPayment(page, totals.total);
  await selectMethod(page, "Transferencia");
  await dialog(page).getByLabel("Número de referencia").fill(reference);

  // Sin confirmar: intento pendiente, la venta sigue abierta.
  await dialog(page).getByRole("button", { name: "Registrar transferencia pendiente" }).click();
  await expect(dialog(page).getByRole("alert")).toContainText("Pago pendiente");
  await expect(dialog(page)).toContainText("La venta sigue abierta");
  await dialog(page).getByRole("button", { name: "Probar otro método" }).click();

  // Confirmada: se cierra la venta con la referencia en la factura.
  await expect(dialog(page).getByLabel("Número de referencia")).toHaveValue(reference);
  await dialog(page).getByRole("checkbox", { name: /Confirmar recepción/ }).check();
  await submitPayment(page).click();

  const sale = await finishSale(page, P_TRANSFER, unit, totals);
  const art = await checkInvoice(page, sale);
  await expect(art.locator("section", { hasText: "Forma de pago" })).toContainText(`Transferencia · Ref. ${reference}`);
  created.push(sale);

  // El intento pendiente no descontó nada: el stock refleja una sola venta.
  stockModel = applyRecipe(stockModel, recipes.get(P_TRANSFER.name)!, P_TRANSFER.qty, -1);
  expect(await readStock(page)).toEqual(stockModel);
});

// ───────────── (g) sin stock ─────────────

test("g) una venta sin stock suficiente es bloqueada (UI y servidor) y no cambia nada", async () => {
  const page = cajero.page;
  const stock = await readStock(page);
  expect(stock).toEqual(stockModel);

  // Insumo en 0: el POS marca el producto como agotado y no deja agregarlo.
  const outSupply = Object.entries(stock).filter(([, qty]) => qty === 0).map(([name]) => name);
  expect(outSupply.length, "debe haber un insumo en 0 (Palitos en los datos de demostración)").toBeGreaterThan(0);
  await openPos(page);
  const outButton = page.getByRole("button", { name: new RegExp(`^Agregar ${escapeRe(P_OUT)}, .*Agotado`) });
  await expect(outButton).toBeDisabled();

  // Carrera: este carrito toma TODO lo vendible del producto con poco stock y otra caja vende una unidad antes.
  const recipe = recipes.get(P_LOW)!;
  const sellable = Math.min(99, ...Object.entries(recipe).map(([supply, qty]) => Math.floor(stock[supply] / qty)));
  expect(sellable, "el producto de stock bajo debe poder venderse al menos 2 veces").toBeGreaterThanOrEqual(2);
  const invoicesBefore = await invoiceCount(page);

  await openPos(page);
  const unit = await addToCart(page, P_LOW, 1);
  const plus = aside(page).getByRole("button", { name: `Agregar una unidad de ${P_LOW}` });
  const counter = aside(page).getByRole("group", { name: `Cantidad de ${P_LOW}`, exact: true }).locator("span");
  for (let i = 2; i <= sellable; i++) {
    await plus.click();
    await expect(counter).toHaveText(String(i));
  }
  await expect(plus).toBeDisabled(); // el tope de la UI es lo vendible según el stock actual
  const totals = await checkCartTotals(page, unit * sellable);

  // La otra caja (misma sesión de cajero, otra pestaña) vende 1 unidad y consume stock.
  const other = await cajero.ctx.newPage();
  await openPos(other);
  const oneUnit = await addToCart(other, P_LOW, 1);
  const oneTotals = await checkCartTotals(other, oneUnit);
  await openPayment(other, oneTotals.total);
  await selectMethod(other, "Efectivo");
  await other.getByRole("button", { name: "Exacto" }).click();
  await submitPayment(other).click();
  const otherSale = await finishSale(other, { name: P_LOW, qty: 1 }, oneUnit, oneTotals);
  await checkInvoice(other, otherSale);
  created.push(otherSale);
  stockModel = applyRecipe(stockModel, recipe, 1, -1);
  await other.close();

  // Ahora el carrito obsoleto ya no cabe: el servidor lo bloquea y dice cuánto falta, calculado del stock real.
  await openPayment(page, totals.total);
  await selectMethod(page, "Efectivo");
  await dialog(page).getByRole("button", { name: "Exacto" }).click();
  await submitPayment(page).click();

  await expect(dialog(page).getByRole("alert")).toContainText("Sin stock suficiente");
  const short = Object.entries(recipe).filter(([supply, qty]) => qty * sellable > stockModel[supply]);
  expect(short.length).toBeGreaterThan(0);
  for (const [supply, qty] of short) {
    await expect(dialog(page).getByRole("listitem").filter({ hasText: supply })).toContainText(
      new RegExp(`Necesita ${qty * sellable} \\S+, hay ${stockModel[supply]} \\S+`),
    );
  }
  await expect(dialog(page).getByText("¡Venta registrada!")).toHaveCount(0);

  // El carrito se ajusta al nuevo tope y el aviso lo explica.
  await dialog(page).getByRole("button", { name: "Ajustar pedido" }).click();
  await expect(page.getByRole("status").filter({ hasText: "El stock cambió" })).toBeVisible();
  const newMax = Math.min(...Object.entries(recipe).map(([supply, qty]) => Math.floor(stockModel[supply] / qty)));
  await expect(counter).toHaveText(String(newMax));

  // Nada se vendió: el stock es el del modelo y solo existe la factura de la otra caja.
  expect(await readStock(page)).toEqual(stockModel);
  expect(await invoiceCount(page)).toBe(invoicesBefore + 1);
});

// ───────────── (h) permisos del cajero ─────────────

test("h) el cajero no accede a Ajustes ni puede editar catálogo, precios, promociones o inventario", async () => {
  const page = cajero.page;

  // Ajustes: sin enlace y la ruta redirige a /panel/sin-permiso.
  await expect(page.getByRole("link", { name: "Ajustes" })).toHaveCount(0);
  await page.goto("/panel/ajustes");
  await page.waitForURL(/\/panel\/sin-permiso$/);
  await expect(page.getByRole("heading", { name: /Sin permiso/ })).toBeVisible();

  // Catálogo / precios: solo lectura.
  await page.goto("/panel/catalogo");
  await expect(page.getByRole("note").filter({ hasText: "Solo lectura" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Nuevo producto" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Editar / })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^(Desactivar|Activar) / })).toHaveCount(0);

  // Inventario: solo lectura.
  await page.goto("/panel/inventario");
  await expect(page.getByRole("note").filter({ hasText: "Solo lectura" })).toBeVisible();
  for (const name of [/^Registrar ingreso/, "Nuevo insumo", /^Ajustar stock/, /^Editar /]) {
    await expect(page.getByRole("button", { name })).toHaveCount(0);
  }

  // Promociones: solo lectura.
  await page.goto("/panel/promociones");
  await expect(page.getByRole("note").filter({ hasText: "Solo lectura" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Nueva promoción" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^(Editar|Eliminar|Desactivar|Activar) / })).toHaveCount(0);

  // Facturas: puede consultar, pero no anular.
  await page.goto(`/panel/facturas/${cashSale.invoiceId}`);
  await expect(page.getByRole("article", { name: `Factura ${cashSale.label}` })).toBeVisible();
  await expect(page.getByRole("button", { name: "Anular factura" })).toHaveCount(0);

  // Servidor: los endpoints de edición responden 403 al cajero y sin sesión no se alcanzan.
  for (const path of ["/panel/catalogo/upload", "/panel/promociones/upload"]) {
    const res = await cajero.ctx.request.post(path);
    expect(res.status(), `POST ${path} como cajero`).toBe(403);
  }
  const anon = await pwRequest.newContext({ baseURL: BASE_URL });
  try {
    // Sin sesión, el proxy corta antes de llegar al endpoint: redirige a /login (o responde 401).
    const res = await anon.post("/panel/catalogo/upload", { maxRedirects: 0 });
    if (res.status() !== 401) {
      expect([301, 302, 303, 307, 308]).toContain(res.status());
      expect(res.headers()["location"]).toContain("/login");
    }
  } finally {
    await anon.dispose();
  }
});

// ───────────── (i) anulación por el admin ─────────────

test("i) el admin anula una factura con motivo y el stock se repone numéricamente", async () => {
  const page = admin.page;
  await login(page, ADMIN);
  await expect(page.getByRole("link", { name: "Ajustes" }).first()).toBeVisible();

  const before = await readStock(page);
  expect(before).toEqual(stockModel);

  await page.goto(`/panel/facturas/${cashSale.invoiceId}`);
  const art = page.getByRole("article", { name: `Factura ${cashSale.label}` });
  await expect(art).toContainText("Emitida");
  await page.getByRole("button", { name: "Anular factura" }).click();
  const dlg = page.getByRole("dialog", { name: `Anular factura ${cashSale.label}` });
  await expect(dlg).toBeVisible();
  const submit = dlg.getByRole("button", { name: "Anular y devolver stock" });
  await dlg.getByLabel("Motivo de la anulación (obligatorio)").fill("abc");
  await expect(submit).toBeDisabled(); // el motivo exige al menos 5 caracteres
  const reason = "Prueba E2E: anulación de venta de demostración";
  await dlg.getByLabel("Motivo de la anulación (obligatorio)").fill(reason);
  await submit.click();

  const voided = art.getByRole("region", { name: "Anulación" });
  await expect(voided).toBeVisible();
  await expect(voided).toContainText(reason);
  await expect(art).toContainText("Anulada");
  await expect(page.getByRole("button", { name: "Anular factura" })).toHaveCount(0); // no se puede anular dos veces

  // Se repone exactamente lo que descontó esa venta (receta × unidades); lo demás no cambia.
  stockModel = applyRecipe(stockModel, recipes.get(P_CASH.name)!, P_CASH.qty, 1);
  const after = await readStock(page);
  expect(after).toEqual(stockModel);
  for (const [supply, qty] of Object.entries(recipes.get(P_CASH.name)!)) {
    expect(after[supply] - before[supply], `reposición de ${supply}`).toBe(qty * P_CASH.qty);
  }

  // El historial de inventario registra la anulación con la factura.
  await page.goto("/panel/inventario?tab=historial&type=anulacion");
  await expect(page.getByRole("link", { name: `Factura ${cashSale.label}` }).first()).toBeVisible();
});

// ───────────── (j) cambio de precio visible en el sitio público ─────────────

test("j) el admin cambia un precio en el panel y se ve en el sitio público; luego se revierte", async () => {
  const page = admin.page;
  const name = P_CASH.name;
  const original = publicPrices[name];
  const changed = original + 35;

  const setPrice = async (cents: number) => {
    await page.goto("/panel/catalogo");
    await page.getByRole("button", { name: `Editar ${name}`, exact: true }).click();
    const dlg = page.getByRole("dialog", { name: "Editar producto" });
    await expect(dlg).toBeVisible();
    await dlg.getByLabel("Precio (USD)").fill(toComma(cents));
    await dlg.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Listo." })).toBeVisible();
  };
  const publicShows = async (cents: number) => {
    await expect
      .poll(() => publicPrice(publicPage, name), { message: `el sitio público debe mostrar ${cents}`, timeout: 60_000, intervals: [1_000, 2_000, 4_000] })
      .toBe(cents);
  };

  // Endpoint de subida: el admin sí está autorizado (400 por falta de archivo, no 403).
  expect((await admin.ctx.request.post("/panel/catalogo/upload")).status()).toBe(400);

  try {
    await setPrice(changed);
    await publicShows(changed);

    // El POS del cajero también toma el precio nuevo, y la factura ya emitida conserva el precio vendido.
    await openPos(cajero.page);
    const posLabel = (await productButton(cajero.page, name).getAttribute("aria-label")) ?? "";
    expect(parseMoney(posLabel)).toBe(changed);
    await cajero.page.goto(`/panel/facturas/${cashSale.invoiceId}`);
    const art = cajero.page.getByRole("article", { name: `Factura ${cashSale.label}` });
    expect(parseMoney((await art.locator("tbody tr td").nth(2).textContent()) ?? "")).toBe(original);
  } finally {
    await setPrice(original);
  }
  await publicShows(original);
});

// ───────────── (k) numeración de facturas ─────────────

test("k) los números de factura creados son distintos y consecutivos", async () => {
  const page = cajero.page;
  expect(created.length).toBeGreaterThanOrEqual(4);
  const labels = created.map((s) => s.label);
  expect(new Set(labels).size).toBe(labels.length);
  for (const l of labels) expect(l).toMatch(/^\d{3}-\d{3}-\d{9}$/);
  // Los intentos rechazados/pendientes/sin stock no consumieron números: no hay huecos entre ventas.
  for (let i = 1; i < created.length; i++) {
    expect(created[i].seq, `${created[i].label} sigue a ${created[i - 1].label}`).toBe(created[i - 1].seq + 1);
  }
  // Todas aparecen en el listado y el total creció exactamente en las facturas creadas.
  expect(await invoiceCount(page)).toBe(invoicesAtStart + created.length);
  await page.goto(`/panel/facturas?q=${encodeURIComponent(labels[labels.length - 1])}`);
  await expect(page.getByRole("link", { name: labels[labels.length - 1] }).first()).toBeVisible();
});

// ───────────── (l) armador de helados ─────────────

// Activar tras el deploy (el armador aún no está en producción).
test.skip("l) armar helado: una línea por componente, total al centavo y stock por receta", async () => {
  const page = cajero.page;
  const parts = [
    { name: "Cono simple", qty: 1 },
    { name: "Mora", qty: 1 },
    { name: "Vainilla", qty: 1 },
    { name: "Grageas", qty: 1 },
  ];
  const partRecipes = new Map<string, Recipe>();
  for (const p of parts) partRecipes.set(p.name, await readRecipe(page, p.name));
  let expected = await readStock(page);

  await openPos(page);
  const units = new Map<string, number>();
  for (const p of parts) units.set(p.name, parseMoney((await productButton(page, p.name).getAttribute("aria-label")) ?? ""));

  await page.getByRole("button", { name: "Armar helado" }).click();
  const b = page.getByRole("dialog", { name: "Armar helado" });
  await b.locator("label").filter({ hasText: "Cono simple" }).click();
  await b.getByRole("button", { name: "Siguiente" }).click();
  await b.getByRole("button", { name: "Agregar una bola de Mora" }).click();
  await b.getByRole("button", { name: "Agregar una bola de Vainilla" }).click();
  await expect(b.getByRole("button", { name: "Agregar una bola de Fresa" })).toBeDisabled(); // tope 2 bolas
  await b.getByRole("button", { name: "Siguiente" }).click();
  await b.getByRole("button", { name: "Agregar una porción de Grageas" }).click();
  await b.getByRole("button", { name: "Siguiente" }).click();
  const subtotal = parts.reduce((s, p) => s + units.get(p.name)! * p.qty, 0);
  await expect(b.getByRole("button", { name: /^Agregar al pedido/ })).toContainText(toComma(subtotal));
  await b.getByRole("button", { name: /^Agregar al pedido/ }).click();
  await expect(b).toBeHidden();

  for (const p of parts) {
    await expect(aside(page).getByRole("group", { name: `Cantidad de ${p.name}`, exact: true }).locator("span")).toHaveText(String(p.qty));
  }
  const totals = await checkCartTotals(page, subtotal);
  await openPayment(page, totals.total);
  await selectMethod(page, "Efectivo");
  await dialog(page).getByRole("button", { name: "Exacto" }).click();
  await submitPayment(page).click();
  await expect(dialog(page).getByText("¡Venta registrada!")).toBeVisible();

  for (const p of parts) expected = applyRecipe(expected, partRecipes.get(p.name)!, p.qty, -1);
  expect(await readStock(page)).toEqual(expected);
});

// ───────────── (m) pantalla de cocina ─────────────

// Activar tras migrar Turso (migración 0003) y desplegar.
test.skip("m) cocina: el pedido cobrado entra 'en preparación' y avanza a listo y entregado", async () => {
  const page = cajero.page;
  const sale = created[created.length - 1];
  await page.goto("/panel/cocina");
  await expect(page.getByRole("heading", { name: "Cocina", level: 1 })).toBeVisible();
  const card = page.locator(`li[data-status]`).filter({ hasText: `#${sale.seq}` }).first();
  await expect(card).toHaveAttribute("data-status", "en_preparacion");
  await card.getByRole("button", { name: /^Marcar listo/ }).click();
  await expect(page.locator(`li[data-status="lista"]`).filter({ hasText: `#${sale.seq}` })).toBeVisible();
  await page.locator(`li[data-status="lista"]`).filter({ hasText: `#${sale.seq}` }).getByRole("button", { name: /^Marcar entregado/ }).click();
  await expect(page.locator(`li[data-status="entregada"]`).filter({ hasText: `#${sale.seq}` })).toBeVisible();
});

// ───────────── (n) programa de puntos ─────────────

// Activar tras migrar Turso (migración 0004), sembrar los ajustes de fidelidad (ensure-settings) y desplegar.
// Necesita un cliente identificado con 10 compras completadas (si no, crear 10 ventas antes) y es destructivo
// como el resto de la secuencia: cada venta crea datos reales.
test.skip("n) fidelidad: con 10 compras el cliente canjea un helado gratis y el cobro lo muestra", async () => {
  const page = cajero.page;
  await page.goto("/panel/pos");
  await aside(page).getByRole("button", { name: /^Cliente/ }).click();
  const clientDialog = page.getByRole("dialog", { name: "Cliente" });
  await clientDialog.getByLabel(/Cédula/).fill("1000000001");
  await clientDialog.getByRole("button", { name: "Buscar", exact: true }).click();
  await clientDialog.getByRole("button", { name: "Usar", exact: true }).click();
  await expect(aside(page).getByText("10 de 10 compras")).toBeVisible();

  await page.getByRole("button", { name: /^Mora/ }).first().click(); // sabor: línea elegible
  await aside(page).getByRole("button", { name: "Canjear helado gratis" }).click();
  await page.getByRole("dialog", { name: "Canjear helado gratis" }).getByRole("button", { name: /Mora/ }).click();
  await expect(aside(page).getByText(/Premio de fidelidad/).first()).toBeVisible();

  await aside(page).getByRole("button", { name: /^Cobrar \$/ }).click();
  await expect(dialog(page).getByText("Premio de fidelidad (helado gratis)")).toBeVisible();
  await selectMethod(page, "Efectivo");
  await dialog(page).getByRole("button", { name: "Exacto" }).click();
  await submitPayment(page).click();
  await expect(dialog(page).getByText("¡Venta registrada!")).toBeVisible();
  await expect(dialog(page).getByText(/Suma 1 compra: ahora/)).toBeVisible();
});
