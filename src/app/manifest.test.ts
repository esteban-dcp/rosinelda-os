import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { THEME_COLOR_LIGHT } from "@/styles/brand-meta";
import manifest from "./manifest";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const m = manifest();
const publicFile = (src: string) => `${ROOT}public${src}`;
/** "/panel/pos?x=1" -> src/app/panel/pos/page.tsx */
const pageFor = (url: string) => `${ROOT}src/app${new URL(url, "https://x").pathname.replace(/\/$/, "")}/page.tsx`;

describe("manifest", () => {
  it("tiene los campos que exigen los instaladores", () => {
    expect(m.name).toBeTruthy();
    expect(m.short_name!.length).toBeLessThanOrEqual(12);
    expect(m.id).toBeTruthy();
    expect(m.start_url).toBe("/panel/pos?source=pwa");
    expect(m.scope).toBe("/");
    expect(m.display).toBe("standalone");
    expect(m.lang).toMatch(/^es/);
    expect(m.theme_color).toBe(THEME_COLOR_LIGHT);
    expect(m.background_color).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it("íconos 192 y 512 'any', maskable y monocromo, y todos existen en public/", () => {
    const icons = m.icons ?? [];
    const has = (sizes: string, purpose: string) => icons.some((i) => i.sizes === sizes && i.purpose === purpose);
    expect(has("192x192", "any")).toBe(true);
    expect(has("512x512", "any")).toBe(true);
    expect(has("512x512", "maskable")).toBe(true);
    expect(icons.some((i) => i.purpose === "monochrome")).toBe(true);
    for (const i of icons) expect(existsSync(publicFile(i.src)), i.src).toBe(true);
  });

  it("accesos directos a rutas reales, con ícono existente", () => {
    const names = (m.shortcuts ?? []).map((s) => s.name);
    expect(names).toEqual(["Vender", "Facturas", "Resumen"]);
    for (const s of m.shortcuts ?? []) {
      expect(existsSync(pageFor(s.url)), s.url).toBe(true);
      for (const i of s.icons ?? []) expect(existsSync(publicFile(i.src)), i.src).toBe(true);
    }
    expect(existsSync(pageFor(m.start_url!))).toBe(true);
  });

  it("capturas del instalador para escritorio y celular", () => {
    const shots = m.screenshots ?? [];
    expect(shots.map((s) => s.form_factor).sort()).toEqual(["narrow", "wide"]);
    for (const s of shots) expect(existsSync(publicFile(s.src)), s.src).toBe(true);
  });
});
