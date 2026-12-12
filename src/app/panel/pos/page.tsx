import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/guards";
import { db } from "@/lib/db/client";
import { currentTimeMs, getIceCreamOfTheDay } from "@/lib/services/dashboard";
import { getPosCatalog } from "@/lib/services/pos-catalog";
import { PosView } from "./pos-view";

export const metadata: Metadata = { title: "Punto de venta · La Rosinelda" };

export default async function Page() {
  const user = await requirePermission("sell");
  const [catalog, dayFlavor] = await Promise.all([
    getPosCatalog({ db }),
    // Dato opcional: si la consulta falla, el POS vende igual sin el destacado.
    getIceCreamOfTheDay({ db }, currentTimeMs()).catch(() => null),
  ]);
  return <PosView catalog={catalog} role={user.role} dayFlavorId={dayFlavor?.productId ?? null} />;
}
