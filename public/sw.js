/*
 * Service worker de Rosinelda OS — mínimo y SIN caché de datos.
 *
 * - Precachea solo /offline (y los estáticos que esa página usa) más íconos y logo.
 * - /_next/static/* (nombres con hash, inmutables), /icons/* y /brand/*: caché primero.
 * - Navegaciones: siempre a la red; si la red falla, responde con /offline.
 * - Todo lo demás (HTML dinámico, RSC, server actions, /api/*, POST…) NO se intercepta:
 *   va directo a la red, nunca se guarda.
 *
 * La versión llega en la URL de registro (/sw.js?v=<build>, ver src/components/pwa/sw-register.tsx);
 * cada build crea un caché nuevo y borra los anteriores al activarse.
 */
const VERSION = new URL(self.location.href).searchParams.get("v") || "dev";
const CACHE = "rosinelda-static-" + VERSION;
const OFFLINE_URL = "/offline";
const PRECACHE = [
  OFFLINE_URL,
  "/brand/logo.svg",
  "/brand/emblem.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
];

/** Decide qué hacer con una petición. Puro: lo prueba src/lib/pwa/sw.test.ts. */
function strategyFor(method, url, mode, origin) {
  if (method !== "GET") return "network";
  const u = new URL(url);
  if (u.origin !== origin) return "network";
  if (u.pathname.startsWith("/api/")) return "network";
  // Páginas públicas en vivo (verificación del QR y pantalla de turnos): nunca se interceptan ni tienen respaldo /offline.
  if (u.pathname === "/turnos" || u.pathname.startsWith("/turnos/") || u.pathname.startsWith("/verificar/")) return "network";
  if (mode === "navigate") return "navigate";
  if (u.pathname.startsWith("/_next/static/")) return "static";
  if (u.pathname.startsWith("/icons/") || u.pathname.startsWith("/brand/")) return "static";
  return "network";
}

/** Recursos de /_next/static que referencia el HTML de /offline (CSS, JS, fuentes). */
function staticAssetsIn(html) {
  const found = new Set();
  const re = /["'(](\/_next\/static\/[^"'()\s#]+)/g; // conserva ?dpl= (protección de versiones)
  let m;
  while ((m = re.exec(html))) found.add(m[1]);
  return [...found];
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(PRECACHE);
      const res = await cache.match(OFFLINE_URL);
      if (res) {
        const assets = staticAssetsIn(await res.text());
        await Promise.all(assets.map((a) => cache.add(a).catch(() => undefined)));
      }
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith("rosinelda-") && k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

// Lo pide el aviso "Hay una versión nueva · Actualizar".
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const strategy = strategyFor(req.method, req.url, req.mode, self.location.origin);

  if (strategy === "navigate") {
    event.respondWith(
      fetch(req).catch(async () => (await caches.match(OFFLINE_URL, { cacheName: CACHE })) || Response.error()),
    );
    return;
  }

  if (strategy === "static") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok && res.type === "basic") cache.put(req, res.clone());
        return res;
      })(),
    );
  }
  // "network": sin respondWith, el navegador va a la red como si no hubiera SW.
});
