import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/guards";
import { db } from "@/lib/db/client";
import { getPosCatalog } from "@/lib/services/pos-catalog";
import { PosView } from "./pos-view";

export const metadata: Metadata = { title: "Punto de venta · La Rosinelda" };

export default async function Page() {
  const user = await requirePermission("sell");
  const catalog = await getPosCatalog({ db });
  return <PosView catalog={catalog} role={user.role} />;
}
