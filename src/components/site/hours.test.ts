import { describe, expect, it } from "vitest";
import { openState, parseHours } from "./hours";

/** Fecha en hora de Guayaquil (UTC−5) → epoch ms. 2026-12-07 es lunes. */
const gye = (iso: string) => Date.parse(`${iso}-05:00`);

describe("parseHours", () => {
  it("entiende el formato de los Ajustes de la demo", () => {
    expect(parseHours("L–D 9:00–19:00")).toEqual([{ days: [0, 1, 2, 3, 4, 5, 6], open: 540, close: 1140 }]);
  });

  it("entiende varios tramos, nombres largos, 'h' y 'a'", () => {
    expect(parseHours("Lunes a viernes 9h00 - 18h00; sábados 10:00 a 20:00")).toEqual([
      { days: [1, 2, 3, 4, 5], open: 540, close: 1080 },
      { days: [6], open: 600, close: 1200 },
    ]);
    expect(parseHours("Todos los días de 9 a 19")).toEqual([{ days: [0, 1, 2, 3, 4, 5, 6], open: 540, close: 1140 }]);
    expect(parseHours("L-V 9:00 am - 6:00 pm")).toEqual([{ days: [1, 2, 3, 4, 5], open: 540, close: 1080 }]);
  });

  it("devuelve null si no se puede interpretar (la UI no inventa estado)", () => {
    expect(parseHours("")).toBeNull();
    expect(parseHours("Consultar por WhatsApp")).toBeNull();
    expect(parseHours("L–D 19:00–9:00")).toBeNull();
    expect(parseHours("Fines 9:00–19:00")).toBeNull();
  });
});

describe("openState (hora de Guayaquil)", () => {
  const rules = parseHours("L–V 9:00–19:00; S 10:00–14:00")!;

  it("abierto: dice a qué hora cierra", () => {
    expect(openState(rules, gye("2026-12-07T10:30:00"))).toEqual({ open: true, at: "19:00", day: null });
  });

  it("cerrado antes de abrir hoy, y de noche abre mañana", () => {
    expect(openState(rules, gye("2026-12-07T08:00:00"))).toEqual({ open: false, at: "09:00", day: null });
    expect(openState(rules, gye("2026-12-07T19:00:00"))).toEqual({ open: false, at: "09:00", day: "mañana" });
  });

  it("el sábado por la tarde salta al lunes", () => {
    expect(openState(rules, gye("2026-12-12T15:00:00"))).toEqual({ open: false, at: "09:00", day: "lunes" });
  });

  it("usa la hora de Guayaquil aunque el reloj esté en UTC", () => {
    // 2026-12-08T00:30Z = lunes 19:30 en Guayaquil → cerrado.
    expect(openState(rules, Date.parse("2026-12-08T00:30:00Z")).open).toBe(false);
  });
});
