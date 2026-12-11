import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/guards";
import { PosView } from "./pos-view";

export const metadata: Metadata = { title: "Punto de venta · La Rosinelda" };

export default async function Page() {
  await requirePermission("sell");
  return <PosView />;
}
