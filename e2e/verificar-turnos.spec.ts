/**
 * E2E del QR verificable (/verificar/<token>) y de la pantalla pública de turnos (/turnos).
 * Respeta E2E_BASE_URL (por defecto producción: ver e2e/base-url.ts). Cada ejecución crea UNA venta de
 * efectivo y la anula al final, así que conviene correrlo contra una base de demostración.
 * Secuencia serial: cada caso deja el estado que el siguiente espera.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  addToCart,
  ADMIN,
  CAJERO,
  checkCartTotals,
  finishSale,
  login,
  newActor,
  openPayment,
  openPos,
  payCashExact,
  type Actor,
  type Sale,
} from "./helpers";

test.describe.configure({ mode: "serial" });

const PRODUCT = { name: "Mora", qty: 1 };
/** axe (WCAG 2 A/AA) en claro y oscuro: sin violaciones serias o críticas (incluye contraste AA). */
async function expectAccessible(page: Page, label: string) {
  await page.waitForTimeout(900); // deja terminar las animaciones de entrada (axe mide con la opacidad actual)
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), `${label} (${scheme})`).toEqual([]);
  }
  await page.emulateMedia({ colorScheme: null });
}

let cajero: Actor;
let admin: Actor;
let anon: Actor; // contexto SIN sesión
let sale: Sale;
let verifyUrl: string;

test.beforeAll(async ({ browser }) => {
  cajero = await newActor(browser);
  admin = await newActor(browser);
  anon = await newActor(browser);
});
test.afterAll(async () => {
  for (const a of [cajero, admin, anon]) await a?.ctx.close();
});

test("a) el cajero cobra en efectivo y el QR de la factura codifica la URL pública de verificación", async () => {
  const page = cajero.page;
  await login(page, CAJERO);
  await openPos(page);
  const unit = await addToCart(page, PRODUCT.name, PRODUCT.qty);
  const totals = await checkCartTotals(page, unit * PRODUCT.qty);
  await openPayment(page, totals.total);
  await payCashExact(page);
  sale = await finishSale(page, PRODUCT, unit, totals);

  const qr = page.getByRole("img", { name: `Código QR de demostración de la factura ${sale.label}` });
  await expect(qr).toBeVisible();
  verifyUrl = (await qr.getAttribute("data-verify-url")) ?? "";
  const u = new URL(verifyUrl);
  expect(u.origin, "el QR usa el host de la solicitud").toBe(new URL(page.url()).origin);
  expect(u.pathname).toMatch(/^\/verificar\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{24}$/);
  await expect(page.getByText("QR de demostración", { exact: false })).toBeVisible();
});

test("b) sin sesión, la URL del QR muestra VÁLIDA con los datos mínimos y sin datos personales", async () => {
  const page = anon.page;
  const res = await page.goto(verifyUrl);
  expect(res?.status()).toBe(200);
  expect(res?.headers()["cache-control"]).toContain("no-store");
  await expect(page).toHaveURL(verifyUrl); // sin redirección a /login
  await expect(page.getByTestId("verify-status")).toContainText("VÁLIDA");
  await expect(page.getByText("Comprobante de demostración", { exact: true })).toBeVisible();
  await expect(page.getByText(sale.label)).toBeVisible();
  await expect(page.locator("main")).toContainText("Efectivo");
  await expect(page.locator("main")).toContainText(/\$\s*[\d.]+,\d{2}/);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expectAccessible(page, "/verificar VÁLIDA");

  const text = await page.locator("main").innerText();
  for (const pii of ["Consumidor final", "9999999999999", "Cajero", PRODUCT.name, "Cédula", "RUC"]) expect(text).not.toContain(pii);
});

test("c) /turnos (sin sesión) muestra el pedido en preparación, solo con su número", async () => {
  const page = anon.page;
  const res = await page.goto("/turnos");
  expect(res?.status()).toBe(200);
  await expect(page).toHaveURL(/\/turnos$/);
  await expect(page.getByRole("heading", { name: "En preparación" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Listos" })).toBeVisible();
  const prep = page.getByRole("region", { name: /^En preparación/ });
  const turno = prep.locator(`[data-turno="${sale.seq}"]`);
  await expect(turno).toBeVisible();
  await expect(turno).toContainText(`#${sale.seq}`);
  await expect(page.getByTestId("turnos-conexion")).toHaveAttribute("data-connected", "1");
  await expectAccessible(page, "/turnos");
  const themeBtn = await page.getByRole("button", { name: /tema claro y oscuro/ }).boundingBox();
  expect(themeBtn!.width).toBeGreaterThanOrEqual(44);
  expect(themeBtn!.height).toBeGreaterThanOrEqual(44);

  const text = await page.locator("main").innerText();
  for (const pii of ["Consumidor final", "Cajero", PRODUCT.name, sale.label]) expect(text).not.toContain(pii);
  const api = await page.request.get("/api/public/turnos");
  expect(api.status()).toBe(200);
  expect(api.headers()["cache-control"]).toBe("no-store");
  const body = await api.text();
  expect(body).toContain(`"numero":${sale.seq}`);
  for (const pii of ["Consumidor final", "Cajero", PRODUCT.name, sale.label]) expect(body).not.toContain(pii);
});

test("d) al marcarlo listo en cocina, /turnos lo pasa a Listos", async () => {
  const kitchen = cajero.page;
  await kitchen.goto("/panel/cocina");
  await expect(kitchen.getByRole("link", { name: /Abrir pantalla de turnos/ })).toHaveAttribute("target", "_blank");
  const card = kitchen.locator(`li[data-sale-id]`).filter({ hasText: `#${sale.seq}` }).first();
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: /Marcar listo/ }).click();

  const page = anon.page;
  await page.goto("/turnos");
  const listos = page.getByRole("region", { name: /^Listos/ });
  await expect(listos.locator(`[data-turno="${sale.seq}"]`)).toBeVisible();
  await expect(page.getByRole("region", { name: /^En preparación/ }).locator(`[data-turno="${sale.seq}"]`)).toHaveCount(0);
  await expectAccessible(page, "/turnos con pedido en Listos");
  await expectAccessible(kitchen, "/panel/cocina");
});

test("e) el admin anula la factura: la verificación pasa a ANULADA (con fecha, sin motivo) y sale de /turnos", async () => {
  const page = admin.page;
  await login(page, ADMIN);
  await page.goto(`/panel/facturas/${sale.invoiceId}`);
  await page.getByRole("button", { name: "Anular factura" }).click();
  const dlg = page.getByRole("dialog", { name: `Anular factura ${sale.label}` });
  const reason = "Prueba E2E verificar: motivo privado";
  await dlg.getByLabel("Motivo de la anulación (obligatorio)").fill(reason);
  await dlg.getByRole("button", { name: "Anular y devolver stock" }).click();
  await expect(page.getByRole("region", { name: "Anulación" })).toBeVisible();

  const v = anon.page;
  await v.goto(verifyUrl);
  await expect(v.getByTestId("verify-status")).toContainText("ANULADA");
  await expect(v.getByTestId("verify-status")).toContainText(/Anulada el \d{2}\/\d{2}\/\d{4}/);
  await expect(v.locator("main")).toHaveCount(1);
  const text = await v.locator("main").innerText();
  expect(text).not.toContain("motivo privado");
  expect(text).not.toContain("VÁLIDA");
  await expectAccessible(v, "/verificar ANULADA");

  await v.goto("/turnos");
  await expect(v.getByRole("heading", { name: "Listos" })).toBeVisible();
  await expect(v.locator(`[data-turno="${sale.seq}"]`)).toHaveCount(0);
});

test("f) token alterado (firma, id o formato): 404 con el mismo mensaje y sin revelar cuál falló", async () => {
  const page = anon.page;
  // El token es lo que sigue a "/verificar/"; el host también lleva puntos, así que no se parte la URL entera.
  const origin = new URL(verifyUrl).origin;
  const [head, sig] = verifyUrl.slice(verifyUrl.lastIndexOf("/") + 1).split(".");
  const flip = (s: string) => s.slice(0, -1) + (s.endsWith("A") ? "B" : "A");
  const bad = [`${origin}/verificar/${head}.${flip(sig)}`, `${origin}/verificar/${flip(head)}.${sig}`, `${origin}/verificar/${head}.${sig.slice(1)}`, `${origin}/verificar/no-es-un-token`];
  const bodies = new Set<string>();
  for (const url of bad) {
    const res = await page.goto(url);
    expect(res?.status(), url).toBe(404);
    await expect(page.getByRole("heading", { name: "Este sabor se nos acabó" })).toBeVisible();
    await expect(page.getByTestId("verify-status")).toHaveCount(0);
    bodies.add(await page.locator("main").innerText());
  }
  expect(bodies.size, "mismo mensaje en todos los casos").toBe(1);
});

test("g) cocina: aviso inline si falla el refresco (sin perder el tablero) y aviso sonoro opcional persistente", async () => {
  const page = cajero.page;
  await page.goto("/panel/cocina");
  await expect(page.getByRole("heading", { name: "Cocina" })).toBeVisible();
  await expect(page.getByTestId("refresh-error")).toHaveCount(0);

  // El aviso sonoro viene apagado y se recuerda en localStorage.
  const sound = page.getByRole("switch", { name: /Aviso sonoro/ });
  await expect(sound).toHaveAttribute("aria-checked", "false");
  await sound.click();
  await expect(sound).toHaveAttribute("aria-checked", "true");
  await page.reload();
  await expect(page.getByRole("switch", { name: /Aviso sonoro/ })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("switch", { name: /Aviso sonoro/ }).click();
  await expect(page.getByRole("switch", { name: /Aviso sonoro/ })).toHaveAttribute("aria-checked", "false");

  // Si el servidor no responde, se avisa y el tablero se conserva; al volver la conexión, el aviso desaparece.
  await page.route("**/api/health", (r) => r.abort());
  await expect(page.getByTestId("refresh-error")).toContainText("No se pudo actualizar, reintentando");
  await expect(page.getByRole("heading", { name: "En preparación" })).toBeVisible();
  await page.unroute("**/api/health");
  await expect(page.getByTestId("refresh-error")).toHaveCount(0);
});
