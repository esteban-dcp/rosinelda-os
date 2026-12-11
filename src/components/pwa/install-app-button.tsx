"use client";

import { useId, useState, useSyncExternalStore } from "react";
import { cn } from "@/components/ui/cn";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

// Estado global: el evento puede dispararse antes de que se monte el botón (y hay dos botones posibles).
let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // mostramos nuestro propio botón
    deferred = e as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    installed = true;
    emit();
  });
}

type Mode = "none" | "prompt" | "ios";

function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** iPhone/iPad (incluye iPadOS que se presenta como Mac) en Safari: allí no existe beforeinstallprompt. */
function isIosSafari(): boolean {
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
  return ios && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
}

function getMode(): Mode {
  if (installed || isStandalone()) return "none";
  if (deferred) return "prompt";
  return isIosSafari() ? "ios" : "none";
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const mq = window.matchMedia("(display-mode: standalone)");
  mq.addEventListener("change", cb);
  return () => {
    listeners.delete(cb);
    mq.removeEventListener("change", cb);
  };
}

/**
 * "Instalar app": solo aparece si el navegador ofrece instalarla y aún no está instalada.
 * En iOS Safari muestra la pista "Compartir → Añadir a inicio". En el servidor no renderiza nada
 * (getServerSnapshot = "none"), así no hay desajuste de hidratación.
 */
export function InstallAppButton({
  className,
  labelClassName,
  hintClassName = "left-0 top-full mt-2",
  tone = "surface",
}: {
  className?: string;
  /** Clases del texto (p. ej. "max-md:sr-only" para dejar solo el ícono en barras estrechas). */
  labelClassName?: string;
  /** Posición de la pista de iOS (globo absoluto respecto al botón). */
  hintClassName?: string;
  tone?: "surface" | "cocoa";
}) {
  const mode = useSyncExternalStore(subscribe, getMode, () => "none" as Mode);
  const [hintOpen, setHintOpen] = useState(false);
  const hintId = useId();
  if (mode === "none") return null;

  const btn = cn(
    "press inline-flex min-h-11 items-center gap-2 rounded-[0.95rem] px-4 font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus",
    tone === "cocoa"
      ? "border border-on-cocoa/30 text-on-cocoa hover:border-accent hover:text-accent"
      : "border border-line-strong bg-surface text-ink hover:border-ink hover:bg-surface-2",
  );
  const icon = (
    <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3v12M7 10l5 5 5-5" />
      <path d="M5 21h14" />
    </svg>
  );

  if (mode === "prompt") {
    return (
      <button
        type="button"
        className={cn(btn, className)}
        onClick={async () => {
          const ev = deferred;
          if (!ev) return;
          await ev.prompt();
          await ev.userChoice;
          deferred = null; // el evento se usa una sola vez
          emit();
        }}
      >
        {icon}
        <span className={labelClassName}>Instalar app</span>
      </button>
    );
  }

  return (
    <div className={cn("relative", className)}>
      <button type="button" className={btn} aria-expanded={hintOpen} aria-controls={hintId} onClick={() => setHintOpen((o) => !o)}>
        {icon}
        <span className={labelClassName}>Instalar app</span>
      </button>
      <p
        id={hintId}
        hidden={!hintOpen}
        className={cn(
          "absolute z-40 w-64 rounded-md p-3 text-left text-sm font-normal shadow-lift",
          hintClassName,
          tone === "cocoa" ? "bg-on-cocoa text-cocoa" : "bg-surface text-ink ring-1 ring-line",
        )}
      >
        En Safari toca <strong>Compartir</strong>{" "}
        <svg aria-hidden className="inline align-[-3px]" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 15V3M8 7l4-4 4 4" />
          <path d="M6 11H5v10h14V11h-1" />
        </svg>{" "}
        y luego <strong>Añadir a inicio</strong>.
      </p>
    </div>
  );
}
