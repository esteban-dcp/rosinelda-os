/**
 * Accesibilidad automática (axe-core, WCAG 2 A/AA) del sitio, el login y el panel.
 *
 * SOLO LECTURA: navega y analiza; no crea ventas ni modifica datos. Se puede ejecutar contra
 * producción (por defecto) o contra un build local con E2E_BASE_URL.
 *
 * Falla si hay violaciones `serious` o `critical`; las `moderate`/`minor` se listan en la salida.
 * Cobertura: sitio, login, 404 y /offline en claro/oscuro a 390×844 y 1440×900; panel (admin y
 * cajero) en claro a 390×844 y 1440×900 y en oscuro a 1440×900.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { BASE_URL } from "./base-url";

const ADMIN = {
  email: process.env.E2E_ADMIN_EMAIL ?? "admin@rosinelda.test",
  password: process.env.E2E_ADMIN_PASSWORD ?? "Rosi-Admin-Paila#2026",
};
const CAJERO = {
  email: process.env.E2E_CAJERO_EMAIL ?? "cajero@rosinelda.test",
  password: process.env.E2E_CAJERO_PASSWORD ?? "Rosi-Caja-Paila#2026",
};

type Theme = "light" | "dark";
type Viewport = { width: number; height: number };
type Role = "admin" | "cajero";
type StorageState = Awaited<ReturnType<import("@playwright/test").BrowserContext["storageState"]>>;

const MOBILE: Viewport = { width: 390, height: 844 };
const DESKTOP: Viewport = { width: 1440, height: 900 };
const BLOCKING = new Set(["serious", "critical"]);

const PUBLIC_PAGES = ["/", "/login", "/esta-pagina-no-existe", "/offline"];
const PANEL_PAGES = ["/panel", "/panel/pos", "/panel/facturas", "/panel/catalogo", "/panel/inventario", "/panel/promociones"];

const sessions: Partial<Record<Role, StorageState>> = {};

async function newPage(browser: Browser, theme: Theme, viewport: Viewport, storageState?: StorageState) {
  const ctx = await browser.newContext({
    baseURL: BASE_URL,
    viewport,
    colorScheme: theme,
    reducedMotion: "reduce",
    locale: "es-EC",
    timezoneId: "America/Guayaquil",
    storageState,
  });
  // El panel recuerda el tema en localStorage; el sitio sigue prefers-color-scheme. Forzamos ambos.
  await ctx.addInitScript((t) => {
    try {
      localStorage.setItem("rs_theme", t);
    } catch {}
    document.documentElement.dataset.theme = t;
  }, theme);
  return ctx.newPage();
}

async function audit(page: Page, label: string) {
  await page.waitForLoadState("networkidle").catch(() => {});
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const blocking = violations.filter((v) => BLOCKING.has(v.impact ?? ""));
  const rest = violations.filter((v) => !BLOCKING.has(v.impact ?? ""));
  const fmt = (v: (typeof violations)[number]) =>
    `  [${v.impact}] ${v.id} (${v.nodes.length}): ${v.help}\n${v.nodes
      .slice(0, 3)
      .map((n) => `      ${n.target.join(" ")} — ${n.failureSummary?.split("\n").slice(1, 2).join("").trim() ?? ""}`)
      .join("\n")}`;
  console.log(
    `${label}: ${blocking.length} serious/critical, ${rest.length} moderate/minor` +
      (violations.length ? `\n${violations.map(fmt).join("\n")}` : ""),
  );
  // Soft: se mide cada pantalla aunque una anterior falle.
  expect.soft(blocking.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), label).toEqual([]);
}

async function session(browser: Browser, role: Role): Promise<StorageState> {
  if (sessions[role]) return sessions[role];
  const who = role === "admin" ? ADMIN : CAJERO;
  const ctx = await browser.newContext({ baseURL: BASE_URL });
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.getByLabel("Correo").fill(who.email);
  await page.getByLabel("Contraseña").fill(who.password);
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
  await page.waitForURL(/\/panel\/?$/);
  sessions[role] = await ctx.storageState();
  await ctx.close();
  return sessions[role];
}

for (const theme of ["light", "dark"] as const) {
  for (const vp of [MOBILE, DESKTOP]) {
    test(`público · ${theme} · ${vp.width}`, async ({ browser }) => {
      const page = await newPage(browser, theme, vp);
      for (const path of PUBLIC_PAGES) {
        await page.goto(path);
        await audit(page, `${path} [${theme} ${vp.width}]`);
      }
      await page.context().close();
    });
  }
}

const PANEL_COMBOS: Array<[Theme, Viewport]> = [
  ["light", MOBILE],
  ["light", DESKTOP],
  ["dark", DESKTOP],
];

for (const role of ["admin", "cajero"] as const) {
  for (const [theme, vp] of PANEL_COMBOS) {
    test(`panel · ${role} · ${theme} · ${vp.width}`, async ({ browser }) => {
      const page = await newPage(browser, theme, vp, await session(browser, role));
      const paths = [...PANEL_PAGES, ...(role === "admin" ? ["/panel/ajustes"] : [])];
      for (const path of paths) {
        await page.goto(path);
        await expect(page).toHaveURL(new RegExp(`${path.replace(/\//g, "\\/")}\\/?(\\?.*)?$`));
        await audit(page, `${path} [${role} ${theme} ${vp.width}]`);
      }
      // Detalle de la primera factura, si existe.
      await page.goto("/panel/facturas");
      const href = await page
        .locator('a[href^="/panel/facturas/"]')
        .evaluateAll((as) => as.map((a) => a.getAttribute("href")).find((h) => h && /^\/panel\/facturas\/[^/?]+$/.test(h)) ?? null);
      if (href) {
        await page.goto(href);
        await audit(page, `${href} [${role} ${theme} ${vp.width}]`);
      }
      await page.context().close();
    });
  }
}
