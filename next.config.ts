import { execSync } from "node:child_process";
import type { NextConfig } from "next";

// Versión del service worker (public/sw.js?v=…): cambia en cada build/commit, así el navegador
// instala el SW nuevo y descarta el caché de estáticos anterior.
function buildId(): string {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA;
  if (sha) return sha.slice(0, 12);
  try {
    return execSync("git rev-parse --short=12 HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return Date.now().toString(36);
  }
}

const nextConfig: NextConfig = {
  images: {
    // 85 para fotos de producto/arte (el valor por defecto, 75, re-comprimía de más las fotos ya optimizadas).
    qualities: [75, 85],
    // Fotos de producto y artes del sitio viven en Vercel Blob (acceso público).
    remotePatterns: [
      { protocol: "https", hostname: "public.blob.vercel-storage.com" },
      { protocol: "https", hostname: "*.public.blob.vercel-storage.com" },
    ],
  },
  env: { NEXT_PUBLIC_BUILD_ID: buildId() },
  async headers() {
    return [
      {
        // El SW debe revisarse en cada visita; nunca desde caché HTTP.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
