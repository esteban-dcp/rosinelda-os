import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { swUrl } from "./sw-version";

// Ejecuta el public/sw.js real en un contexto aislado y extrae sus funciones puras.
const code = readFileSync(new URL("../../../public/sw.js", import.meta.url), "utf8");
const ctx: Record<string, unknown> = {
  URL,
  self: { location: { href: "https://rosinelda.test/sw.js?v=abc123", origin: "https://rosinelda.test" }, addEventListener: () => {} },
};
runInNewContext(`${code}\nthis.__sw = { strategyFor, staticAssetsIn, CACHE };`, ctx);
const sw = ctx.__sw as {
  strategyFor: (method: string, url: string, mode: string, origin: string) => string;
  staticAssetsIn: (html: string) => string[];
  CACHE: string;
};
const O = "https://rosinelda.test";
const s = (method: string, path: string, mode = "cors") => sw.strategyFor(method, `${O}${path}`, mode, O);

describe("service worker", () => {
  it("la versión del caché sale de ?v=", () => {
    expect(sw.CACHE).toBe("rosinelda-static-abc123");
  });

  it("nunca intercepta POST, server actions ni /api", () => {
    expect(s("POST", "/panel/pos", "navigate")).toBe("network");
    expect(s("POST", "/panel/pos")).toBe("network");
    expect(s("GET", "/api/health")).toBe("network");
    expect(s("GET", "/api/x", "navigate")).toBe("network");
  });

  it("las páginas públicas en vivo (/turnos y /verificar) no se interceptan ni tienen respaldo offline", () => {
    for (const path of ["/turnos", "/turnos/", "/verificar/abc.def"]) {
      expect(s("GET", path, "navigate")).toBe("network");
      expect(s("GET", `${path}?_rsc=1`)).toBe("network");
    }
  });

  it("HTML y RSC dinámicos van a la red sin caché; solo las navegaciones tienen respaldo /offline", () => {
    expect(s("GET", "/panel?_rsc=1")).toBe("network");
    expect(s("GET", "/panel/facturas", "navigate")).toBe("navigate");
    expect(s("GET", "/_next/image?url=x")).toBe("network");
  });

  it("caché solo para estáticos inmutables del mismo origen", () => {
    expect(s("GET", "/_next/static/chunks/app.js")).toBe("static");
    expect(s("GET", "/icons/icon-192.png")).toBe("static");
    expect(s("GET", "/brand/logo.svg")).toBe("static");
    expect(sw.strategyFor("GET", "https://cdn.example/_next/static/a.js", "cors", O)).toBe("network");
  });

  it("extrae los estáticos que usa la página /offline", () => {
    const html = `<link rel="stylesheet" href="/_next/static/css/a.css"/><script src="/_next/static/chunks/b.js?dpl=1"></script><link rel="preload" href="/_next/static/media/f.woff2"/><img src="/brand/logo.svg"/>`;
    expect(sw.staticAssetsIn(html).sort()).toEqual(["/_next/static/chunks/b.js?dpl=1", "/_next/static/css/a.css", "/_next/static/media/f.woff2"]);
  });

  it("URL de registro con la versión saneada", () => {
    expect(swUrl("abc123")).toBe("/sw.js?v=abc123");
    expect(swUrl(undefined)).toBe("/sw.js");
    expect(swUrl("a b/../c")).toBe("/sw.js?v=abc");
  });
});
