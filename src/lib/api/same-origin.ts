/**
 * Defensa CSRF extra para las subidas: si el navegador manda `Origin`, debe ser el mismo host.
 * `Origin: null` (o cualquier valor que no sea una URL) se rechaza en vez de lanzar.
 */
export function isSameOrigin(origin: string | null, host: string | null): boolean {
  if (origin === null || origin === "") return true; // sin cabecera: peticiones del mismo origen o no navegador
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
