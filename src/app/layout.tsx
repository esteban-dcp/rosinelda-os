import type { Metadata, Viewport } from "next";
import { Open_Sans } from "next/font/google";
import "./globals.css";
import { siteUrl } from "@/lib/site-url";
import { THEME_COLOR_DARK, THEME_COLOR_LIGHT } from "@/styles/brand-meta";

// Fuente oficial: Myriad Pro (comercial, no se publica). Respaldo oficial de la guía visual: Open Sans,
// variable (300–800) con cursiva, para títulos, menú, botones y texto.
const openSans = Open_Sans({
  variable: "--font-open-sans",
  subsets: ["latin"],
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: "La Rosinelda",
  description: "Heladería artesanal desde 1988 · Ibarra",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: THEME_COLOR_LIGHT },
    { media: "(prefers-color-scheme: dark)", color: THEME_COLOR_DARK },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es"
      className={`${openSans.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
