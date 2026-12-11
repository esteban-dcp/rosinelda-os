/** URL de registro del service worker; la versión del build viaja en ?v= y nombra su caché. */
export function swUrl(buildId: string | undefined): string {
  const v = (buildId ?? "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
  return v ? `/sw.js?v=${v}` : "/sw.js";
}
