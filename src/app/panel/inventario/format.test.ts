import { describe, expect, it } from "vitest";
import { formatDelta, formatInt, formatQty } from "./format";

describe("formato de cantidades", () => {
  it("agrupa miles con punto y mantiene enteros", () => {
    expect(formatInt(1250)).toBe("1.250");
    expect(formatInt(999)).toBe("999");
    expect(formatInt(1234567)).toBe("1.234.567");
    expect(formatQty(3, "u")).toBe("3 u");
    expect(formatQty(1250, "g")).toBe("1.250 g");
  });
  it("delta con signo", () => {
    expect(formatDelta(250, "g")).toBe("+250 g");
    expect(formatDelta(-1000, "ml")).toBe("−1.000 ml");
    expect(formatDelta(0, "u")).toBe("0 u");
  });
});
