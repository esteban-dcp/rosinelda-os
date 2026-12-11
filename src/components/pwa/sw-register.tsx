"use client";

import { useEffect, useState } from "react";
import { swUrl } from "@/lib/pwa/sw-version";

/**
 * Registra public/sw.js (solo en producción) y avisa cuando hay un SW nuevo en espera.
 * "Actualizar" le pide que tome el control y recarga una sola vez.
 */
export function SwRegister() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    let cancelled = false;
    const sw = navigator.serviceWorker;

    const track = (reg: ServiceWorkerRegistration) => {
      // Solo es "versión nueva" si ya había un SW controlando la página.
      if (reg.waiting && sw.controller) setWaiting(reg.waiting);
      reg.addEventListener("updatefound", () => {
        const next = reg.installing;
        next?.addEventListener("statechange", () => {
          if (!cancelled && next.state === "installed" && sw.controller) setWaiting(next);
        });
      });
    };

    sw.register(swUrl(process.env.NEXT_PUBLIC_BUILD_ID), { scope: "/", updateViaCache: "none" })
      .then((reg) => !cancelled && track(reg))
      .catch(() => undefined); // sin SW la app funciona igual (solo pierde la página sin conexión)

    return () => {
      cancelled = true;
    };
  }, []);

  if (!waiting) return null;

  const update = () => {
    navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload(), { once: true });
    waiting.postMessage({ type: "SKIP_WAITING" });
  };

  return (
    <div
      role="status"
      className="vp-rise fixed inset-x-0 top-[max(0.5rem,env(safe-area-inset-top))] z-50 mx-auto flex w-fit max-w-[calc(100%-1rem)] items-center gap-3 rounded-pill bg-cocoa py-1.5 pl-4 pr-1.5 text-sm font-semibold text-on-cocoa shadow-lift"
    >
      Hay una versión nueva
      <button
        type="button"
        onClick={update}
        className="press inline-flex min-h-11 items-center rounded-pill bg-accent px-4 font-semibold text-on-accent focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        Actualizar
      </button>
    </div>
  );
}
