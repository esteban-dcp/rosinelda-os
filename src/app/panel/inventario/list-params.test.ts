import { describe, expect, it } from "vitest";
import { historyQuery, parseParams } from "./list-params";

describe("parseParams", () => {
  it("valores por defecto y saneado", () => {
    expect(parseParams({})).toMatchObject({ tab: "insumos", history: { page: 1, type: "", from: "" } });
    const p = parseParams({ tab: "historial", type: "venta", from: "2026-02-30x", page: "-3", supply: ["a", "b"] });
    expect(p.tab).toBe("historial");
    expect(p.history).toMatchObject({ type: "venta", from: "", page: 1, supply: "a" });
    expect(parseParams({ tab: "hack", type: "otro" })).toMatchObject({ tab: "insumos", history: { type: "" } });
  });
  it("historyQuery omite lo vacío", () => {
    expect(historyQuery({ type: "ajuste", page: 2 })).toBe("?tab=historial&type=ajuste&page=2");
    expect(historyQuery({})).toBe("?tab=historial");
  });
});
