"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

const KEY = "rs_theme";

/** Alterna data-theme claro/oscuro en <html> y lo recuerda en localStorage. */
export function ThemeToggle() {
  useEffect(() => {
    const saved = localStorage.getItem(KEY);
    if (saved === "light" || saved === "dark") document.documentElement.dataset.theme = saved;
  }, []);

  function toggle() {
    const el = document.documentElement;
    const dark = el.dataset.theme
      ? el.dataset.theme === "dark"
      : window.matchMedia("(prefers-color-scheme: dark)").matches;
    const next = dark ? "light" : "dark";
    el.dataset.theme = next;
    localStorage.setItem(KEY, next);
  }

  return (
    <Button variant="ghost" onClick={toggle} aria-label="Cambiar entre tema claro y oscuro">
      Tema claro/oscuro
    </Button>
  );
}
