"use client";

import { useSyncExternalStore } from "react";

function subscribe(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

/** Aviso fijo arriba del contenido del panel cuando el equipo pierde la conexión. */
export function ConnectionBanner() {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  return (
    <div role="status" aria-live="polite" className="sticky top-[env(safe-area-inset-top)] z-30">
      {!online && (
        <p className="vp-rise mb-4 flex min-h-11 items-center justify-center gap-2 rounded-md bg-warning-bg px-4 shadow-1 ring-1 ring-warning/30 py-2 text-center text-sm font-bold text-warning">
          <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M2 2l20 20M8.5 16.5a5 5 0 0 1 7 0M5 12.9a10 10 0 0 1 5.2-2.8M19 12.9a10 10 0 0 0-2.3-1.6M2 8.8a15 15 0 0 1 4.2-2.6M22 8.8A15 15 0 0 0 11 5" />
            <path d="M12 20h.01" />
          </svg>
          Sin conexión: no se puede cobrar
        </p>
      )}
    </div>
  );
}
