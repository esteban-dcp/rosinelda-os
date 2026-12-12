/**
 * "El cajero vende desde un celular de 390 px": entra, agrega 2 productos, cobra en efectivo con
 * vuelto, ve su factura, y en ninguna pantalla visitada hay scroll horizontal.
 *
 * ESCRIBE DATOS (crea una venta). Se ejecuta contra E2E_BASE_URL (p. ej. un `next dev` local con una
 * BD de prueba). Contra producción (URL por defecto) se salta salvo que se pida con E2E_ALLOW_PROD=1.
 */
import { expect, test, type Page } from "@playwright/test";
import { CAJERO, escapeRe, INVOICE_RE, parseMoney, productButton } from "./helpers";

const VIEWPORT = { width: 390, height: 844 };

test.use({ viewport: VIEWPORT, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
test.skip(!process.env.E2E_BASE_URL && process.env.E2E_ALLOW_PROD !== "1", "Crea una venta: defina E2E_BASE_URL (entorno de prueba).");

/**
 * Sin scroll horizontal. Con `isMobile` el navegador agranda el viewport de diseño si algo
 * desborda, así que se compara contra el ancho físico (390), no contra innerWidth.
 */
async function expectNoHorizontalScroll(page: Page, where: string) {
  const width = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth));
  expect(width, `${where}: ancho del documento`).toBeLessThanOrEqual(VIEWPORT.width);
}

test("el cajero vende desde un celular de 390 px", async ({ page }) => {
  // 1. Ingreso
  await page.goto("/login");
  await expectNoHorizontalScroll(page, "login");
  await page.getByLabel("Correo").fill(CAJERO.email);
  await page.getByLabel("Contraseña").fill(CAJERO.password);
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
  await page.waitForURL(/\/panel\/?$/);
  await expectNoHorizontalScroll(page, "resumen");

  // 2. POS: en celular el pedido vive en una hoja inferior ("Ver pedido"), no en la columna lateral.
  await page.goto("/panel/pos");
  await expect(page.getByRole("heading", { name: "Punto de venta" })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Pedido actual" })).toBeHidden();
  await expectNoHorizontalScroll(page, "POS");

  const products = ["Mora", "Coco"];
  let subtotal = 0;
  for (const name of products) {
    const btn = productButton(page, name);
    await btn.scrollIntoViewIfNeeded();
    subtotal += parseMoney((await btn.getAttribute("aria-label")) ?? "");
    await btn.tap();
    await expect(btn).toHaveAccessibleName(/1 en el pedido/);
  }

  const bar = page.getByRole("button", { name: /^Ver pedido/ });
  await expect(bar).toContainText("(2)");
  await bar.tap();
  const sheet = page.getByRole("dialog", { name: "Pedido" });
  await expect(sheet).toBeVisible();
  for (const name of products) await expect(sheet.getByRole("group", { name: `Cantidad de ${name}`, exact: true })).toBeVisible();
  const subtotalShown = sheet.locator("dt", { hasText: /^Subtotal$/ }).locator("xpath=following-sibling::dd[1]").locator(".sr-only");
  await expect.poll(async () => parseMoney((await subtotalShown.textContent()) ?? "")).toBe(subtotal);
  await expectNoHorizontalScroll(page, "hoja del pedido");

  // El botón de cobrar queda dentro de la pantalla (la hoja no lo tapa).
  const pay = sheet.getByRole("button", { name: /^Cobrar \$/ });
  await pay.scrollIntoViewIfNeeded();
  const box = await pay.boundingBox();
  expect(box && box.y + box.height <= VIEWPORT.height && box.height >= 44, "Cobrar visible y >= 44 px").toBe(true);
  await pay.tap();

  // 3. Cobro en efectivo con vuelto
  const dlg = page.getByRole("dialog", { name: "Cobrar pedido" });
  await expect(dlg).toBeVisible();
  const totalText = dlg.locator("p", { hasText: "Total a cobrar" }).locator("span[data-num]");
  const total = parseMoney((await totalText.textContent()) ?? "");
  expect(total).toBeGreaterThan(subtotal); // con IVA
  await dlg.locator("label").filter({ hasText: /^Efectivo$/ }).tap();
  const cash = dlg.getByLabel("Efectivo recibido");
  // >= 16 px: el teclado virtual no hace zoom al enfocar.
  expect(parseFloat(await cash.evaluate((el) => getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
  const bill = Math.ceil((total + 1) / 500) * 500; // billete redondo que deja vuelto
  await cash.fill(`${bill / 100}`);
  await expect(dlg.getByText(/Vuelto:/)).toBeVisible();
  await expectNoHorizontalScroll(page, "cobro");
  await dlg.getByRole("button", { name: /^Cobrar \$/ }).tap();

  await expect(dlg.getByText("¡Venta registrada!")).toBeVisible();
  const label = INVOICE_RE.exec(await dlg.innerText())?.[1];
  expect(label, "número de factura").toBeTruthy();
  const change = dlg.locator("dt", { hasText: "Vuelto" }).locator("xpath=following-sibling::dd[1]");
  expect(parseMoney((await change.textContent()) ?? "")).toBe(bill - total);
  await expectNoHorizontalScroll(page, "venta registrada");

  // 4. Factura
  await dlg.getByRole("link", { name: "Ver / imprimir factura" }).tap();
  await page.waitForURL(/\/panel\/facturas\/[^/]+$/);
  const invoice = page.getByRole("article", { name: `Factura ${label}` });
  await expect(invoice).toBeVisible();
  for (const name of products) await expect(invoice.getByText(new RegExp(`^${escapeRe(name)}`)).first()).toBeVisible();
  expect(parseMoney((await invoice.locator("dt", { hasText: /^TOTAL$/ }).locator("xpath=following-sibling::dd[1]").textContent()) ?? "")).toBe(total);
  await expectNoHorizontalScroll(page, "factura");

  // 5. Lista de facturas en tarjetas
  await page.goto("/panel/facturas");
  await expect(page.getByText(label!).filter({ visible: true }).first()).toBeVisible();
  await expectNoHorizontalScroll(page, "facturas");
});
