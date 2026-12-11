import type { Action } from "@/lib/auth/permissions";

export interface NavItem {
  href: string;
  label: string;
  action: Action;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { href: "/panel", label: "Resumen", action: "dashboard:view" },
  { href: "/panel/pos", label: "Punto de venta", action: "sell" },
  { href: "/panel/cocina", label: "Cocina", action: "kitchen:view" },
  { href: "/panel/facturas", label: "Facturas", action: "invoice:view" },
  { href: "/panel/catalogo", label: "Catálogo", action: "catalog:view" },
  { href: "/panel/inventario", label: "Inventario", action: "inventory:view" },
  { href: "/panel/promociones", label: "Promociones", action: "promo:view" },
  { href: "/panel/ajustes", label: "Ajustes", action: "settings:edit" },
];
