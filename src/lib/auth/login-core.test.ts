import { beforeEach, describe, expect, it } from "vitest";
import { isRateLimited, rateLimitSize, recordFail, resetRateLimit } from "./login-core";

const WINDOW = 10 * 60 * 1000;
beforeEach(() => resetRateLimit());

describe("limitador de intentos", () => {
  it("bloquea tras 5 fallos por IP+correo y solo a esa combinación", () => {
    for (let i = 0; i < 4; i++) recordFail("1.1.1.1", "a@x.ec", 1000);
    expect(isRateLimited("1.1.1.1", "a@x.ec", 1000)).toBe(false);
    recordFail("1.1.1.1", "A@x.ec", 1000);
    expect(isRateLimited("1.1.1.1", "a@x.ec", 2000)).toBe(true);
    expect(isRateLimited("2.2.2.2", "a@x.ec", 2000)).toBe(false);
    expect(isRateLimited("1.1.1.1", "b@x.ec", 2000)).toBe(false);
  });

  it("se desbloquea al vencer la ventana", () => {
    for (let i = 0; i < 5; i++) recordFail("1.1.1.1", "a@x.ec", 0);
    expect(isRateLimited("1.1.1.1", "a@x.ec", WINDOW)).toBe(true);
    expect(isRateLimited("1.1.1.1", "a@x.ec", WINDOW + 1)).toBe(false);
  });

  it("purga las entradas caducadas de otras claves", () => {
    for (let i = 0; i < 100; i++) recordFail(`ip${i}`, "a@x.ec", 0);
    expect(rateLimitSize()).toBe(100);
    recordFail("nueva", "a@x.ec", WINDOW + 1);
    expect(rateLimitSize()).toBe(1);
  });

  it("tiene un tope duro y descarta las más antiguas", () => {
    for (let i = 0; i < 6000; i++) recordFail(`ip${i}`, "a@x.ec", 1000 + i);
    expect(rateLimitSize()).toBeLessThanOrEqual(5000);
    for (let i = 0; i < 5; i++) recordFail("ip5999", "a@x.ec", 8000);
    expect(isRateLimited("ip5999", "a@x.ec", 8000)).toBe(true);
    expect(isRateLimited("ip0", "a@x.ec", 8000)).toBe(false);
  });
});
