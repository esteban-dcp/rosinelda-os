import { describe, expect, it } from "vitest";
import { checkResetAllowed } from "./reset-guard";

describe("checkResetAllowed", () => {
  it("permite BD local (file:) y sin URL", () => {
    expect(checkResetAllowed("file:./local.db", false)).toEqual({ ok: true });
    expect(checkResetAllowed(undefined, false)).toEqual({ ok: true });
    expect(checkResetAllowed("", false)).toEqual({ ok: true });
  });

  it("aborta contra una URL remota sin --allow-remote", () => {
    for (const url of ["libsql://x-y.turso.io", "https://x.turso.io", "wss://x.turso.io"]) {
      const r = checkResetAllowed(url, false);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.message).toContain("--allow-remote");
    }
  });

  it("permite remoto solo con --allow-remote", () => {
    expect(checkResetAllowed("libsql://x-y.turso.io", true)).toEqual({ ok: true });
  });
});
