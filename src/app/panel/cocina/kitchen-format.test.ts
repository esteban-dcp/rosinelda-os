import { describe, expect, it } from "vitest";
import { ADVANCE, formatMinutes, formatUpdatedAgo, newIds, urgencyOf } from "./kitchen-format";

describe("kitchen-format", () => {
  it("urgencia por minutos", () => {
    expect([0, 4, 5, 9, 10, 45].map(urgencyOf)).toEqual(["ok", "ok", "warn", "warn", "late", "late"]);
  });
  it("textos de tiempo", () => {
    expect(formatMinutes(0)).toBe("Recién");
    expect(formatMinutes(12)).toBe("12 min");
    expect(formatUpdatedAgo(1000)).toBe("Actualizado ahora");
    expect(formatUpdatedAgo(7400)).toBe("Actualizado hace 7 s");
    expect(formatUpdatedAgo(125_000)).toBe("Actualizado hace 2 min");
  });
  it("botón primario por estado y pedidos nuevos", () => {
    expect(ADVANCE.en_preparacion).toEqual({ to: "lista", label: "Marcar listo" });
    expect(ADVANCE.lista).toEqual({ to: "entregada", label: "Marcar entregado" });
    expect(ADVANCE.entregada).toBeNull();
    expect(newIds(new Set(["a"]), ["a", "b", "c"])).toEqual(["b", "c"]);
  });
});
