import { describe, expect, it } from "vitest";
import { initialStockAt, RECOMMENDED_BACKDATE_DAYS } from "../../../scripts/backdate";
import { guayaquilDay } from "./dashboard";

const NOW = Date.UTC(2026, 11, 11, 22, 30); // vie 11-dic-2026 17:30 Guayaquil

describe("initialStockAt (seed --backdate-days)", () => {
  it("con 0 días es el instante actual (comportamiento anterior)", () => {
    expect(initialStockAt(NOW, 0)).toBe(NOW);
  });
  it("con N días cae a las 8:00 de Guayaquil de hace N días", () => {
    const t = initialStockAt(NOW, 15);
    expect(guayaquilDay(t)).toBe("2026-11-26");
    expect(new Date(t).toISOString()).toBe("2026-11-26T13:00:00.000Z");
  });
  it("15 días recomendados: anterior al inicio del periodo demo de 14 días", () => {
    expect(RECOMMENDED_BACKDATE_DAYS).toBe(15);
    expect(initialStockAt(NOW, RECOMMENDED_BACKDATE_DAYS)).toBeLessThan(Date.UTC(2026, 10, 28, 5));
  });
});
