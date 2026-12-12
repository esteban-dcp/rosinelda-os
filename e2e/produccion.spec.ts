/**
 * E2E de las bases del concurso contra el entorno de producción (o E2E_BASE_URL), parte 1.
 *
 * Es UNA secuencia (modo serial, 1 worker): cada caso deja el estado que el siguiente espera.
 * Las aserciones usan valores leídos de la UI/BD y calculados aparte con aritmética entera
 * (IVA del 15 % half-up), nunca números fijos. La parte 2 (descuentos, factura/QR, fidelidad,
 * reposición, PWA/API e integridad) está en produccion2.spec.ts.
 * Cada venta crea datos reales: ejecutar solo contra una base de demostración y después
 * restaurarla con `pnpm db:seed --reset` (README, sección 7).
 */
import { expect, request as pwRequest, test, type Page } from "@playwright/test";
import { BASE_URL } from "./base-url";
import {
  addToCart,
  ADMIN,
  APPROVED_LAST4,
  applyRecipe,
  aside,
  CAJERO,
  checkCartTotals,
  checkInvoice,
  dialog,
  escapeRe,
  finishSale,
  invoiceCount,
  login,
  newActor,
  openPayment,
  openPos,
  P_CARD,
  P_CASH,
  P_LOW,
  P_OUT,
  P_REJECT,
  P_TRANSFER,
  parseMoney,
  productButton,
  publicPrice,
  readRecipe,
  readStock,
  REJECT_LAST4,
  selectMethod,
  submitPayment,
  taxOf,
  toComma,
  toInput,
  type Actor,
  type Recipe,
  type Sale,
  type Stock,
} from "./helpers";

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

type PublicPromo = { kind: "percent" | "fixed"; value: number; scope: "product" | "category" | "all"; productName: string | null; categoryName: string | null };

/** Oráculo de promociones: la mayor aplicable a la línea (percent: half-up sobre la línea; fixed: por unidad, tope la línea). */
function promoOracle(promos: PublicPromo[], line: { name: string; category: string; unit: number; qty: number }): number {
  const sub = line.unit * line.qty;
  const best = promos
    .filter((p) => p.scope === "all" || (p.scope === "product" && p.productName === line.name) || (p.scope === "category" && p.categoryName === line.category))
    .map((p) => (p.kind === "percent" ? Math.floor((sub * p.value + 50) / 100) : Math.min(p.value * line.qty, sub)));
  return Math.min(sub, Math.max(0, ...best));
}

let builderSale: Sale;

test("l) armar helado: una línea por componente, promoción y total al centavo, stock por receta", async () => {
  const page = cajero.page;
  const parts = [
    { name: "Cono simple", category: "Conos", qty: 1 },
    { name: "Mora", category: "Sabores", qty: 1 },
    { name: "Vainilla", category: "Sabores", qty: 1 },
    { name: "Grageas", category: "Toppings", qty: 1 },
  ];
  const partRecipes = new Map<string, Recipe>();
  for (const p of parts) partRecipes.set(p.name, await readRecipe(page, p.name));
  let expected = await readStock(page);

  // Promociones vigentes del sitio: oráculo independiente del descuento que muestra el POS.
  const promoRes = await page.request.get("/api/public/promotions");
  expect(promoRes.status()).toBe(200);
  const promos = ((await promoRes.json()) as { promotions: PublicPromo[] }).promotions;

  await openPos(page);
  const units = new Map<string, number>();
  for (const p of parts) units.set(p.name, parseMoney((await productButton(page, p.name).getAttribute("aria-label")) ?? ""));

  await page.getByRole("button", { name: "Armar helado" }).click();
  const b = page.getByRole("dialog", { name: "Armar helado" });
  await expect(b).toBeVisible();
  await b.locator("label").filter({ hasText: "Cono simple" }).click();
  await b.getByRole("button", { name: "Siguiente" }).click();
  await b.getByRole("button", { name: "Agregar una bola de Mora" }).click();
  await b.getByRole("button", { name: "Agregar una bola de Vainilla" }).click();
  await expect(b.getByRole("button", { name: "Agregar una bola de Fresa" })).toBeDisabled(); // tope de 2 bolas del cono simple
  await b.getByRole("button", { name: "Siguiente" }).click();
  await b.getByRole("button", { name: "Agregar una porción de Grageas" }).click();
  await b.getByRole("button", { name: "Siguiente" }).click();
  const subtotal = parts.reduce((s, p) => s + units.get(p.name)! * p.qty, 0);
  const addBtn = b.getByRole("button", { name: /^Agregar al pedido/ });
  await expect(addBtn).toContainText(toComma(subtotal));
  await addBtn.click();
  await expect(b).toBeHidden();

  // Una línea por componente, cada una con su cantidad.
  for (const p of parts) {
    await expect(aside(page).getByRole("group", { name: `Cantidad de ${p.name}`, exact: true }).locator("span")).toHaveText(String(p.qty));
  }
  const promoExpected = parts.reduce((s, p) => s + promoOracle(promos, { name: p.name, category: p.category, unit: units.get(p.name)!, qty: p.qty }), 0);
  const totals = await checkCartTotals(page, subtotal, { promo: promoExpected });
  await openPayment(page, totals.total);
  await selectMethod(page, "Efectivo");
  await dialog(page).getByRole("button", { name: "Exacto" }).click();
  await submitPayment(page).click();
  await expect(dialog(page).getByText("¡Venta registrada!")).toBeVisible();
  const label = /\b(\d{3}-\d{3}-\d{9})\b/.exec(await dialog(page).innerText())![1];
  const paid = dialog(page).locator("dt", { hasText: "Total cobrado" }).locator("xpath=following-sibling::dd[1]");
  expect(parseMoney((await paid.textContent()) ?? "")).toBe(totals.total);

  // Factura: una fila por componente con su precio y total de línea; subtotal, IVA y total al centavo.
  await dialog(page).getByRole("link", { name: "Ver / imprimir factura" }).click();
  await page.waitForURL(/\/panel\/facturas\/[^/]+$/);
  const art = page.getByRole("article", { name: `Factura ${label}` });
  await expect(art.locator("tbody tr")).toHaveCount(parts.length);
  for (const p of parts) {
    const row = art.locator("tbody tr").filter({ has: page.locator("td", { hasText: new RegExp(`^${escapeRe(p.name)}`) }) });
    await expect(row.locator("td").nth(0)).toHaveText(String(p.qty));
    expect(parseMoney((await row.locator("td").nth(2).textContent()) ?? "")).toBe(units.get(p.name));
  }
  const dd = (l: RegExp) => art.locator("dt").filter({ hasText: l }).locator("xpath=following-sibling::dd[1]");
  expect(parseMoney((await dd(/^Subtotal$/).textContent()) ?? "")).toBe(subtotal);
  expect(parseMoney((await dd(/^Base imponible$/).textContent()) ?? "")).toBe(subtotal - promoExpected);
  expect(parseMoney((await dd(/^IVA/).textContent()) ?? "")).toBe(taxOf(subtotal - promoExpected));
  expect(parseMoney((await dd(/^TOTAL$/).textContent()) ?? "")).toBe(totals.total);
  builderSale = {
    label,
    seq: Number(label.slice(-9)),
    invoiceId: new URL(page.url()).pathname.split("/").pop()!,
    totals,
    unit: 0,
    qty: parts.length,
    name: "Helado armado",
  };
  created.push(builderSale);

  for (const p of parts) expected = applyRecipe(expected, partRecipes.get(p.name)!, p.qty, -1);
  stockModel = expected;
  expect(await readStock(page)).toEqual(stockModel);
});

// ───────────── (m) pantalla de cocina ─────────────

/** Tarjeta de un pedido en cocina por su número corto ("#123"), sin confundir "#12" con "#123". */
const kitchenCard = (page: Page, seq: number, status?: string) =>
  page.locator(status ? `li[data-status="${status}"]` : "li[data-status]").filter({ hasText: new RegExp(`#${seq}(?!\\d)`) });

test("m) cocina: el pedido nuevo entra 'en preparación', avanza de a un paso a listo y entregado, y el anulado no aparece", async () => {
  const page = cajero.page;
  await page.goto("/panel/cocina");
  await expect(page.getByRole("heading", { name: "Cocina", level: 1 })).toBeVisible();

  // La venta del armador entra en preparación con sus componentes.
  const card = kitchenCard(page, builderSale.seq);
  await expect(card).toHaveCount(1);
  await expect(card).toHaveAttribute("data-status", "en_preparacion");
  for (const name of ["Cono simple", "Mora", "Vainilla", "Grageas"]) await expect(card).toContainText(name);

  // Un solo paso por vez: en preparación solo ofrece "Marcar listo".
  await expect(card.getByRole("button", { name: /^Marcar entregado/ })).toHaveCount(0);
  await card.getByRole("button", { name: /^Marcar listo/ }).click();
  const ready = kitchenCard(page, builderSale.seq, "lista");
  await expect(ready).toBeVisible();
  await expect(ready.getByRole("button", { name: /^Marcar listo/ })).toHaveCount(0);
  await ready.getByRole("button", { name: /^Marcar entregado/ }).click();
  const done = kitchenCard(page, builderSale.seq, "entregada");
  await expect(done).toBeVisible();
  await expect(done.getByRole("button")).toHaveCount(0); // entregado: sin más pasos
  await expect(kitchenCard(page, builderSale.seq)).toHaveCount(1);

  // La venta anulada en el caso (i) ya no está en el tablero (ni en preparación ni entregada).
  await expect(kitchenCard(page, cashSale.seq)).toHaveCount(0);
  // Las ventas vivas de la suite siguen en preparación.
  await expect(kitchenCard(page, created[created.length - 2].seq, "en_preparacion")).toHaveCount(1);
});
