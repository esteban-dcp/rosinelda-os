import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('./brand.css', import.meta.url), 'utf8');

/** Lee `--nombre: valor;` (resuelve var(--x) y light-dark(claro, oscuro)). */
function raw(name: string): string {
  const m = css.match(new RegExp(`--${name}:\\s*([^;]+);`));
  if (!m) throw new Error(`Token --${name} no encontrado en brand.css`);
  return m[1]!.replace(/\/\*.*?\*\//g, '').trim();
}
function token(name: string, mode: 'light' | 'dark'): string {
  const v = raw(name);
  const ref = v.match(/^var\(--([\w-]+)\)$/);
  if (ref) return token(ref[1]!, mode);
  const ld = v.match(/^light-dark\(\s*(#[0-9a-f]{6})\s*,\s*(#[0-9a-f]{6})\s*\)$/i);
  if (ld) return mode === 'light' ? ld[1]! : ld[2]!;
  if (/^#[0-9a-f]{6}$/i.test(v)) return v;
  throw new Error(`Token --${name} no es un HEX: ${v}`);
}

function lum(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function ratio(a: string, b: string): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

// [texto, fondo]: texto normal, mínimo 4.5:1 (WCAG AA).
const TEXT_PAIRS: [string, string][] = [
  ['ink', 'surface'],
  ['ink', 'surface-2'],
  ['ink-muted', 'surface'],
  ['ink-muted', 'surface-2'],
  ['primary-text', 'surface'],
  ['primary-text', 'surface-2'],
  ['on-primary', 'primary-strong'], // botón primario
  ['on-secondary', 'secondary'],
  ['on-accent', 'accent'],
  ['success-fg', 'success-bg'],
  ['warning-fg', 'warning-bg'],
  ['error-fg', 'error-bg'],
  ['error-fg', 'surface'],
  ['on-cocoa', 'cocoa'], // pie de página y bandas de chocolate
  ['on-cocoa-muted', 'cocoa'],
  // Vibe Pack: texto café sobre amarillo y celeste (nunca blanco), blanco sobre rojo
  ['rosi-cafe', 'brand-3'],
  ['rosi-cafe', 'brand-2'],
  ['rosi-cafe', 'rosi-beige'],
  ['on-primary', 'brand-1'],
  ['rosi-cafe', 'rosi-blanco'], // logo sobre su plato
];

// [elemento, fondo]: texto grande o componentes de UI, mínimo 3:1 (WCAG 1.4.11).
const UI_PAIRS: [string, string][] = [
  ['line-strong', 'surface'],
  ['focus-ring', 'surface'],
  ['focus-ring', 'surface-2'],
  ['brand-1', 'surface'], // CTA rojo sobre la superficie; también la celda más intensa del mapa de calor (tarjeta bg-surface)
  ['primary-text', 'surface-2'],
  // Botón sólido deshabilitado (button.tsx): borde punteado sobre crema; su texto es ink-muted sobre surface-2 (arriba).
  ['line-strong', 'surface-2'],
];

describe('Vibe Pack', () => {
  it('blanco sobre amarillo o celeste no llega a AA (por eso el texto encima es café)', () => {
    expect(ratio('#ffffff', token('brand-3', 'light'))).toBeLessThan(4.5);
    expect(ratio('#ffffff', token('brand-2', 'light'))).toBeLessThan(4.5);
  });
});

for (const mode of ['light', 'dark'] as const) {
  describe(`contraste AA (${mode})`, () => {
    it.each(TEXT_PAIRS)('%s sobre %s >= 4.5:1', (fg, bg) => {
      expect(ratio(token(fg, mode), token(bg, mode))).toBeGreaterThanOrEqual(4.5);
    });
    it('botón destructivo (blanco sobre danger-solid) >= 4.5:1', () => {
      expect(ratio('#ffffff', token('danger-solid', mode))).toBeGreaterThanOrEqual(4.5);
    });
    it.each(UI_PAIRS)('%s sobre %s >= 3:1 (UI / texto grande)', (fg, bg) => {
      expect(ratio(token(fg, mode), token(bg, mode))).toBeGreaterThanOrEqual(3);
    });
  });
}
