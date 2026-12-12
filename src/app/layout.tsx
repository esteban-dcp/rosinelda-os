import type { Metadata, Viewport } from "next";
import { Open_Sans } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";
import { siteUrl } from "@/lib/site-url";
import { THEME_COLOR_DARK, THEME_COLOR_LIGHT } from "@/styles/brand-meta";
import { SwRegister } from "@/components/pwa/sw-register";

// Fuente oficial entregada por la marca: Myriad Pro. Solo se recibió el peso Bold, así que se usa en
// títulos, menú, botones y todo texto en negrita (ver globals.css). Para el texto corrido y la cursiva
// editorial (que Myriad Bold no tiene) queda el respaldo oficial de la guía: Open Sans (300–800, cursiva).
const myriadPro = localFont({
  src: "./fonts/MyriadPro-Bold.otf",
  variable: "--font-myriad",
  weight: "700",
  style: "normal",
  display: "swap",
});
const openSans = Open_Sans({
  variable: "--font-open-sans",
  subsets: ["latin"],
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: "La Rosinelda",
  description: "Heladería artesanal desde 1988 · Ibarra",
  applicationName: "La Rosinelda",
  // iOS: pantalla completa al abrir desde el inicio; el ícono es src/app/apple-icon.png.
  appleWebApp: { capable: true, title: "Rosinelda", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Pinta bajo la muesca/indicador de inicio; las barras fijas se apartan con env(safe-area-inset-*).
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: THEME_COLOR_LIGHT },
    { media: "(prefers-color-scheme: dark)", color: THEME_COLOR_DARK },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es"
      className={`${myriadPro.variable} ${openSans.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {children}
        <SwRegister />
      </body>
    </html>
  );
}
