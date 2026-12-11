import type { MetadataRoute } from "next";
import { THEME_COLOR_LIGHT } from "@/styles/brand-meta";

// PWA instalable. Íconos: scripts/pwa-assets.mjs. Capturas del instalador: public/screenshots/ (webp).
// theme_color/background_color salen de brand-meta.ts (copia de --brand-1).
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/panel/pos",
    name: "La Rosinelda · Mostrador",
    short_name: "Rosinelda",
    description: "Punto de venta, facturas e inventario de la heladería La Rosinelda, Ibarra.",
    lang: "es-EC",
    dir: "ltr",
    start_url: "/panel/pos?source=pwa",
    scope: "/",
    display: "standalone",
    orientation: "any",
    theme_color: THEME_COLOR_LIGHT,
    // Pantalla de arranque en Android: rojo de la marca con el emblema sobre su plato blanco.
    background_color: THEME_COLOR_LIGHT,
    categories: ["business", "food", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icons/monochrome-512.png", sizes: "512x512", type: "image/png", purpose: "monochrome" },
    ],
    shortcuts: [
      {
        name: "Vender",
        short_name: "Vender",
        description: "Abrir el punto de venta",
        url: "/panel/pos?source=pwa-shortcut",
        icons: [{ src: "/icons/shortcut-vender.png", sizes: "96x96", type: "image/png" }],
      },
      {
        name: "Facturas",
        short_name: "Facturas",
        description: "Buscar y reimprimir facturas",
        url: "/panel/facturas?source=pwa-shortcut",
        icons: [{ src: "/icons/shortcut-facturas.png", sizes: "96x96", type: "image/png" }],
      },
      {
        name: "Resumen",
        short_name: "Resumen",
        description: "Ventas del día y del periodo",
        url: "/panel?source=pwa-shortcut",
        icons: [{ src: "/icons/shortcut-resumen.png", sizes: "96x96", type: "image/png" }],
      },
    ],
    screenshots: [
      {
        src: "/screenshots/escritorio.webp",
        sizes: "1280x720",
        type: "image/webp",
        form_factor: "wide",
        label: "Página de La Rosinelda en escritorio",
      },
      {
        src: "/screenshots/movil.webp",
        sizes: "390x844",
        type: "image/webp",
        form_factor: "narrow",
        label: "Punto de venta en el celular",
      },
    ],
  };
}
