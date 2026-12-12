import { describe, expect, it } from "vitest";
import { announcement, diffTurns, parseTurns, type TurnsData } from "./turnos-core";

const T = (n: number) => ({ numero: n, etiqueta: `#${n}`, creado: 1000 + n });
const D = (p: number[], l: number[]): TurnsData => ({ preparando: p.map(T), listos: l.map(T), actualizado: 5 });

describe("parseTurns", () => {
  it("acepta la forma esperada y descarta campos extra (defensa en profundidad contra PII)", () => {
    const parsed = parseTurns({ preparando: [{ ...T(1), nombre: "Ana" }], listos: [], actualizado: 9 });
    expect(parsed).toEqual({ preparando: [T(1)], listos: [], actualizado: 9 });
    expect(JSON.stringify(parsed)).not.toContain("Ana");
  });
  it("rechaza respuestas mal formadas", () => {
    for (const bad of [null, 3, {}, { preparando: [], listos: [] }, { preparando: [{ numero: "1" }], listos: [], actualizado: 1 }, { preparando: {}, listos: [], actualizado: 1 }]) {
      expect(parseTurns(bad)).toBeNull();
    }
  });
});

describe("diffTurns", () => {
  it("la primera carga no marca novedades", () => {
    expect(diffTurns(null, D([1, 2], [3]))).toEqual({ nuevos: [], aListo: [] });
  });
  it("detecta pedidos nuevos y los que pasan a listo", () => {
    const d = diffTurns(D([1, 2], []), D([3], [1, 2]));
    expect(d.nuevos.map((t) => t.numero)).toEqual([3]);
    expect(d.aListo.map((t) => t.numero)).toEqual([1, 2]);
  });
  it("un pedido que ya estaba listo o desaparece (entregado) no es novedad", () => {
    expect(diffTurns(D([1], [2]), D([], [2]))).toEqual({ nuevos: [], aListo: [] });
  });
  it("un pedido que aparece directamente en listos (entre dos lecturas) no destella ni es nuevo", () => {
    expect(diffTurns(D([], []), D([], [7]))).toEqual({ nuevos: [], aListo: [] });
  });
});

describe("announcement", () => {
  it("compone el aviso accesible", () => {
    expect(announcement(diffTurns(D([1], []), D([2], [1])))).toBe("Listo: pedido #1. En preparación: pedido #2");
    expect(announcement({ nuevos: [], aListo: [] })).toBe("");
  });
});
