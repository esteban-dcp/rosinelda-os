"use client";

/** Recarga la URL que falló (el SW sirve /offline en su lugar, así que la barra conserva la original). */
export function RetryButton() {
  return (
    <button
      type="button"
      onClick={() => window.location.reload()}
      className="press inline-flex min-h-14 items-center rounded-pill bg-primary px-7 text-lg font-semibold text-on-primary shadow-lift hover:brightness-110 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      Reintentar
    </button>
  );
}
