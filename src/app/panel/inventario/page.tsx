import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/guards";
import { InventarioView } from "./inventario-view";

export const metadata: Metadata = { title: "Inventario · La Rosinelda" };

export default async function Page() {
  await requirePermission("inventory:view");
  return <InventarioView />;
}
