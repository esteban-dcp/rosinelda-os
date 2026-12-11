import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/guards";
import { FacturasView } from "./facturas-view";

export const metadata: Metadata = { title: "Facturas · La Rosinelda" };

export default async function Page() {
  await requirePermission("invoice:view");
  return <FacturasView />;
}
