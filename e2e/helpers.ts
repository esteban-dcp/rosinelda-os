/**
 * Utilidades compartidas por las suites E2E de producción (constantes del dominio, oráculos puros,
 * actores por rol y lecturas/acciones de la UI). Sin estado de módulo: cada spec es autosuficiente.
 */
import { expect, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { BASE_URL } from "./base-url";

// ───────────── constantes del dominio (bases del concurso / docs/DEMO_CREDENTIALS.md) ─────────────

export const ADMIN = {
  email: process.env.E2E_ADMIN_EMAIL ?? "admin@rosinelda.test",
  password: process.env.E2E_ADMIN_PASSWORD ?? "Rosi-Admin-Paila#2026",
};
export const CAJERO = {
  email: process.env.E2E_CAJERO_EMAIL ?? "cajero@rosinelda.test",
  password: process.env.E2E_CAJERO_PASSWORD ?? "Rosi-Caja-Paila#2026",
};
/** IVA de las bases: 15 % = 1500 puntos básicos. */
export const IVA_BPS = 1500;
export const REJECT_LAST4 = "0000";
export const APPROVED_LAST4 = "4242";
export const INVOICE_RE = /\b(\d{3}-\d{3}-\d{9})\b/;

// Productos de prueba (Sabores: sin promoción propia; la promo, si hubiera, se lee del carrito).
export const P_CASH = { name: "Mora", qty: 2 };
export const P_REJECT = { name: "Taxo", qty: 1 };
export const P_CARD = { name: "Coco", qty: 1 };
export const P_TRANSFER = { name: "Chocolate", qty: 3 };
export const P_LOW = "Café"; // su insumo Café está bajo el mínimo
export const P_OUT = "Helados de palo"; // su insumo Palitos está en 0

// ───────────── utilidades puras ─────────────

export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** "$1.234,50" / "−$0,50" -> centavos (valor absoluto). */
export function parseMoney(text: string): number {
  const m = /\$\s*([\d.]+),(\d{2})/.exec(text);
  if (!m) throw new Error(`No es un monto: "${text}"`);
  return Number(m[1].replace(/\./g, "")) * 100 + Number(m[2]);
}

/** Centavos -> "12.34" (valor para un <input>). */
export const toInput = (cents: number) => `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
/** Centavos -> "12,34" (formato del campo de precio del catálogo). */
export const toComma = (cents: number) => toInput(cents).replace(".", ",");

/** Oráculo independiente de la app: IVA = base × bps / 10000, half-up, con enteros. */
export const taxOf = (baseCents: number) => Math.floor((baseCents * IVA_BPS + 5000) / 10000);

export const intOf = (text: string) => Number(/-?[\d.]+/.exec(text)![0].replace(/\./g, ""));

export type Stock = Record<string, number>;
export type Recipe = Record<string, number>;

export function applyRecipe(stock: Stock, recipe: Recipe, units: number, sign: 1 | -1): Stock {
  const next = { ...stock };
  for (const [supply, qty] of Object.entries(recipe)) {
    if (!(supply in next)) throw new Error(`Insumo desconocido en la receta: ${supply}`);
    next[supply] += sign * qty * units;
  }
  return next;
}

// ───────────── actores (un contexto por rol; la traza la gestiona el runner) ─────────────

export type Actor = { ctx: BrowserContext; page: Page };

export async function newActor(browser: Browser): Promise<Actor> {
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

export async function login(page: Page, who: { email: string; password: string }) {
  await page.goto("/login");
  await page.getByLabel("Correo").fill(who.email);
  await page.getByLabel("Contraseña").fill(who.password);
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
  await page.waitForURL(/\/panel\/?$/);
}

// ───────────── lecturas de la UI ─────────────

/** Stock de todos los insumos desde /panel/inventario (tabla de insumos). */
export async function readStock(page: Page): Promise<Stock> {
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
export async function readRecipe(page: Page, product: string): Promise<Recipe> {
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

export async function invoiceCount(page: Page): Promise<number> {
  await page.goto("/panel/facturas");
  const summary = page.getByText(/\d+ facturas? · página \d+ de \d+/);
  const empty = page.getByText("Aún no hay facturas");
  await expect(summary.or(empty)).toBeVisible();
  if (await empty.isVisible()) return 0;
  return intOf(await summary.innerText());
}

export async function publicPrice(page: Page, product: string): Promise<number> {
  await page.goto("/");
  const heading = page.getByRole("heading", { name: product, exact: true, level: 4 });
  await expect(page.locator("#menu").getByRole("heading", { name: product, exact: true, level: 4 })).toBeAttached();
  const item = page.locator("#menu li").filter({ has: heading });
  return parseMoney((await item.locator(".price > .sr-only").first().textContent()) ?? "");
}

// ───────────── POS ─────────────

export const aside = (page: Page) => page.getByRole("complementary", { name: "Pedido actual" });
export const dialog = (page: Page) => page.getByRole("dialog", { name: "Cobrar pedido" });

export async function openPos(page: Page) {
  await page.goto("/panel/pos");
  await expect(page.getByRole("heading", { name: "Punto de venta" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Agregar / }).first()).toBeVisible();
}

export const productButton = (page: Page, name: string) => page.getByRole("button", { name: new RegExp(`^Agregar ${escapeRe(name)}, `) });

/** Agrega `qty` unidades y devuelve el precio unitario (en centavos) que muestra el POS. */
export async function addToCart(page: Page, name: string, qty: number): Promise<number> {
  const btn = productButton(page, name);
  const unit = parseMoney((await btn.getAttribute("aria-label")) ?? "");
  const counter = aside(page).getByRole("group", { name: `Cantidad de ${name}`, exact: true }).locator("span");
  for (let i = 1; i <= qty; i++) {
    await btn.click();
    await expect(counter).toHaveText(String(i));
  }
  return unit;
}

/** Valor (centavos) de una fila del resumen del pedido (lee el texto accesible, no la cifra animada); 0 si la fila no existe. */
export async function cartCents(page: Page, label: RegExp): Promise<number> {
  const dt = aside(page).locator("dt").filter({ hasText: label });
  if ((await dt.count()) === 0) return 0;
  const dd = dt.locator("xpath=following-sibling::dd[1]");
  return parseMoney((await dd.locator(".sr-only").textContent()) ?? "");
}

export type Totals = {
  subtotal: number;
  /** Suma de promociones + premio de fidelidad + descuento manual (= sales.discount_cents). */
  discount: number;
  promo: number;
  loyalty: number;
  manual: number;
  tax: number;
  total: number;
};

/**
 * Comprueba el resumen del pedido contra el oráculo (IVA half-up sobre la base final, total = base + IVA).
 * Los descuentos (promoción vigente, premio, descuento manual) se leen de la UI; `expected` permite fijar
 * alguno con un valor calculado de forma independiente.
 */
export async function checkCartTotals(
  page: Page,
  subtotal: number,
  expected: Partial<{ promo: number; loyalty: number; manual: number }> = {},
): Promise<Totals> {
  await expect.poll(() => cartCents(page, /^Subtotal$/)).toBe(subtotal);
  const promo = expected.promo ?? (await cartCents(page, /^Promociones$/));
  const loyalty = expected.loyalty ?? (await cartCents(page, /^Premio de fidelidad$/));
  const manual = expected.manual ?? (await cartCents(page, /^Descuento manual$/));
  if (expected.promo !== undefined) await expect.poll(() => cartCents(page, /^Promociones$/)).toBe(promo);
  if (expected.loyalty !== undefined) await expect.poll(() => cartCents(page, /^Premio de fidelidad$/)).toBe(loyalty);
  if (expected.manual !== undefined) await expect.poll(() => cartCents(page, /^Descuento manual$/)).toBe(manual);
  const discount = promo + loyalty + manual;
  expect(discount).toBeLessThanOrEqual(subtotal);
  const tax = taxOf(subtotal - discount);
  const total = subtotal - discount + tax;
  await expect.poll(() => cartCents(page, /^IVA/)).toBe(tax);
  await expect.poll(() => cartCents(page, /^Total$/)).toBe(total);
  await expect(aside(page).locator("dt").filter({ hasText: /^IVA/ })).toContainText("15 %");
  return { subtotal, discount, promo, loyalty, manual, tax, total };
}

export async function openPayment(page: Page, total: number) {
  await aside(page).getByRole("button", { name: /^Cobrar \$/ }).click();
  await expect(dialog(page)).toBeVisible();
  const shown = dialog(page).locator("p", { hasText: "Total a cobrar" }).locator("span[data-num]");
  await expect.poll(async () => parseMoney((await shown.textContent()) ?? "")).toBe(total);
}

export async function selectMethod(page: Page, label: "Efectivo" | "Tarjeta" | "Transferencia") {
  await dialog(page).locator("label").filter({ hasText: new RegExp(`^${label}$`) }).click();
  await expect(dialog(page).getByRole("radio", { name: label })).toBeChecked();
}

export const submitPayment = (page: Page) => dialog(page).getByRole("button", { name: /^Cobrar \$/ });

export type Sale = { label: string; seq: number; invoiceId: string; totals: Totals; unit: number; qty: number; name: string; change?: number };

/** Con la venta ya cobrada (diálogo en "¡Venta registrada!"): lee y valida el resultado y abre la factura. */
export async function finishSale(page: Page, line: { name: string; qty: number }, unit: number, totals: Totals): Promise<Sale> {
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
export async function checkInvoice(page: Page, sale: Sale): Promise<Locator> {
  const art = page.getByRole("article", { name: `Factura ${sale.label}` });
  await expect(art).toBeVisible();
  const dd = (label: RegExp) => art.locator("dt").filter({ hasText: label }).locator("xpath=following-sibling::dd[1]");
  const money = async (label: RegExp) => parseMoney((await dd(label).textContent()) ?? "");

  const row = art.locator("tbody tr");
  await expect(row).toHaveCount(1);
  const cells = row.locator("td");
  await expect(cells.nth(0)).toHaveText(String(sale.qty));
  await expect(cells.nth(1)).toHaveText(new RegExp(`^${escapeRe(sale.name)}`));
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

// ───────────── clientes, pago rápido y descuento manual (POS) ─────────────

/** Centavos -> "$1.234,50" (mismo formato de la app, es-EC). */
export const fmtCents = (cents: number) =>
  `$${Math.floor(cents / 100).toLocaleString("de-DE")},${String(cents % 100).padStart(2, "0")}`;

/** Cobra en efectivo exacto (el diálogo de cobro ya debe estar abierto con el total correcto). */
export async function payCashExact(page: Page) {
  await selectMethod(page, "Efectivo");
  await dialog(page).getByRole("button", { name: "Exacto" }).click();
  await submitPayment(page).click();
}

/** Abre el diálogo "Cliente" desde el pedido. */
export async function openCustomerDialog(page: Page) {
  await aside(page).getByRole("button", { name: /^Cliente/ }).click();
  const dlg = page.getByRole("dialog", { name: "Cliente" });
  await expect(dlg).toBeVisible();
  return dlg;
}

/** Busca un cliente por documento y lo elige (debe existir). */
export async function selectCustomer(page: Page, doc: string, name: string) {
  const dlg = await openCustomerDialog(page);
  await dlg.getByLabel(/Cédula \(10 dígitos\) o RUC/).fill(doc);
  await dlg.getByRole("button", { name: "Buscar", exact: true }).click();
  await expect(dlg.getByText(name, { exact: true })).toBeVisible();
  await dlg.getByRole("button", { name: "Usar", exact: true }).click();
  await expect(dlg).toBeHidden();
  await expect(aside(page).getByText(name, { exact: true })).toBeVisible();
}

/** Crea un cliente de prueba por la UI del POS y lo deja elegido en el pedido. */
export async function createCustomerInPos(page: Page, doc: string, name: string) {
  const dlg = await openCustomerDialog(page);
  await dlg.getByRole("button", { name: "Crear cliente" }).click();
  await dlg.getByLabel("Nombre").fill(name);
  await dlg.getByLabel("Cédula o RUC").fill(doc);
  await dlg.getByRole("button", { name: "Guardar y usar" }).click();
  await expect(dlg).toBeHidden();
  await expect(aside(page).getByText(name, { exact: true })).toBeVisible();
}

/** Abre el formulario "Descuento manual" y devuelve su contenedor. */
export async function openDiscountForm(page: Page) {
  await aside(page).getByRole("button", { name: /^Aplicar descuento/ }).click();
  const form = aside(page).getByRole("form", { name: "Descuento manual" });
  await expect(form).toBeVisible();
  return form;
}

/** Tope del cajero en puntos básicos leído de la UI ("máx. 10 %" / "máx. 12,5 %"); null si no hay tope visible. */
export async function readCapBps(page: Page): Promise<number | null> {
  const btn = aside(page).getByRole("button", { name: /^Aplicar descuento/ });
  const m = /máx\.\s*(\d+)(?:,(\d+))?\s*%/.exec((await btn.textContent()) ?? "");
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
}

/** Descuento porcentual (bps) sobre la base, half-up con enteros (oráculo independiente). */
export const percentOf = (baseCents: number, bps: number) => Math.floor((baseCents * bps + 5000) / 10000);

/** Texto de un porcentaje en bps para escribirlo en el campo ("10", "12,5"). */
export const bpsText = (bps: number) => String(bps / 100).replace(".", ",");
