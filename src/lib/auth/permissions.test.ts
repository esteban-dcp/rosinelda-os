import { describe, expect, it } from "vitest";
import { ACTIONS, can, type Action } from "./permissions";

const CASHIER_ALLOWED: Action[] = [
  "sell",
  "sale:discount",
  "invoice:view",
  "catalog:view",
  "inventory:view",
  "promo:view",
  "dashboard:view",
  "kitchen:view",
  "kitchen:update",
];

describe("can()", () => {
  for (const action of ACTIONS) {
    it(`admin puede ${action}`, () => {
      expect(can("admin", action)).toBe(true);
    });
    const allowed = CASHIER_ALLOWED.includes(action);
    it(`cajero ${allowed ? "puede" : "NO puede"} ${action}`, () => {
      expect(can("cajero", action)).toBe(allowed);
    });
    it(`sin rol no puede ${action}`, () => {
      expect(can(null, action)).toBe(false);
      expect(can(undefined, action)).toBe(false);
    });
  }

  it("el cajero nunca edita ni anula ni cambia ajustes", () => {
    for (const a of ACTIONS) {
      if (a.endsWith(":edit") || a === "invoice:void") expect(can("cajero", a)).toBe(false);
    }
  });

  it("rol desconocido se deniega", () => {
    expect(can("hacker" as never, "sell")).toBe(false);
  });
});
