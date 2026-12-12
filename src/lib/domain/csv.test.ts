import { describe, expect, it } from "vitest";
import { centsToDollars, csvCell, csvRow, CSV_BOM, neutralizeFormula, toCsv, usd } from "./csv";

describe("centsToDollars", () => {
  it.each([
    [0, "0.00"],
    [5, "0.05"],
    [100, "1.00"],
    [1250, "12.50"],
    [73_874, "738.74"],
    [123_456_789, "1234567.89"],
    [-5, "-0.05"],
    [-1250, "-12.50"],
  ])("%i centavos → %s", (c, s) => expect(centsToDollars(c)).toBe(s));
  it("rechaza no enteros", () => {
    expect(() => centsToDollars(1.5)).toThrow();
    expect(() => centsToDollars(Number.NaN)).toThrow();
  });
});

describe("csvCell", () => {
  it("texto simple sin comillas", () => expect(csvCell("Café")).toBe("Café"));
  it("null/undefined → vacío", () => {
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
  });
  it("coma, comilla y saltos de línea se entrecomillan; la comilla se duplica", () => {
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('dijo "hola"')).toBe('"dijo ""hola"""');
    expect(csvCell("línea1\nlínea2")).toBe('"línea1\nlínea2"');
    expect(csvCell("a\r\nb")).toBe('"a\r\nb"');
  });
  it("números enteros y decimales tal cual", () => {
    expect(csvCell(42)).toBe("42");
    expect(csvCell(-3)).toBe("-3");
    expect(csvCell(2.5)).toBe("2.5");
    expect(() => csvCell(Infinity)).toThrow();
  });
  it("importes: 2 decimales y un negativo NO se prefija", () => {
    expect(csvCell(usd(1250))).toBe("12.50");
    expect(csvCell(usd(-5))).toBe("-0.05");
  });
  it.each(["=SUM(A1)", "+1+1", "-2+3", "@cmd", "\tx", "\rx"])("fórmula %j se prefija con apóstrofo", (t) => {
    expect(neutralizeFormula(t)).toBe(`'${t}`);
    expect(csvCell(t).replace(/^"|"$/g, "")).toBe(`'${t}`);
  });
  it("fórmula con coma: prefijo y comillas", () => {
    expect(csvCell('=HYPERLINK("http://x","y")')).toBe(`"'=HYPERLINK(""http://x"",""y"")"`);
  });
  it("texto que solo contiene = + - @ en medio no se toca", () => {
    expect(neutralizeFormula("a=b")).toBe("a=b");
    expect(neutralizeFormula("Cliente - demo")).toBe("Cliente - demo");
  });
});

describe("toCsv", () => {
  it("BOM, CRLF y fila final", () => {
    const out = toCsv(["a", "b"], [["x,y", usd(100)], [null, "z"]]);
    expect(out.startsWith(CSV_BOM)).toBe(true);
    expect(out.slice(1)).toBe('a,b\r\n"x,y",1.00\r\n,z\r\n');
  });
  it("csvRow une con coma", () => expect(csvRow(["a", 1, null])).toBe("a,1,"));
});
