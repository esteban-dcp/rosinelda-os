import { describe, expect, it } from "vitest";
import { dayEndMs, dayStartMs, formatDateTime, parseFilters, toQueryString } from "./list-params";

describe("parseFilters", () => {
  it("normaliza y descarta valores inválidos", () => {
    expect(parseFilters({ q: "  abc ", from: "2026-13-45", to: "2026-05-01", status: "x", page: "-3" })).toEqual({
      q: "abc",
      from: "",
      to: "2026-05-01",
      status: "",
      page: 1,
    });
    expect(parseFilters({ status: "anulada", page: ["4", "5"] })).toMatchObject({ status: "anulada", page: 4 });
  });
  it("rango del día en hora de Guayaquil y round-trip de query", () => {
    expect(dayStartMs("2026-05-01")).toBe(Date.UTC(2026, 4, 1, 5, 0, 0));
    expect(dayEndMs("2026-05-01")).toBe(Date.UTC(2026, 4, 2, 4, 59, 59, 999));
    expect(toQueryString({ q: "a b", status: "emitida", page: 2 })).toBe("?q=a+b&status=emitida&page=2");
    expect(toQueryString({ page: 1 })).toBe("");
  });
  it("formatea en America/Guayaquil", () => {
    expect(formatDateTime(Date.UTC(2026, 4, 1, 5, 30))).toContain("00:30");
  });
});
