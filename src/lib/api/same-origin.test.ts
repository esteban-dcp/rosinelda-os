import { describe, expect, it } from "vitest";
import { isSameOrigin } from "./same-origin";

describe("isSameOrigin", () => {
  it("acepta el mismo host y la ausencia de Origin", () => {
    expect(isSameOrigin("https://rosinelda.example", "rosinelda.example")).toBe(true);
    expect(isSameOrigin("http://localhost:3000", "localhost:3000")).toBe(true);
    expect(isSameOrigin(null, "rosinelda.example")).toBe(true);
    expect(isSameOrigin("", "rosinelda.example")).toBe(true);
  });

  it("rechaza otro host, otro puerto y Origin: null sin lanzar", () => {
    expect(isSameOrigin("https://evil.example", "rosinelda.example")).toBe(false);
    expect(isSameOrigin("http://localhost:3001", "localhost:3000")).toBe(false);
    expect(isSameOrigin("null", "rosinelda.example")).toBe(false);
    expect(isSameOrigin("no es una url", "rosinelda.example")).toBe(false);
  });
});
