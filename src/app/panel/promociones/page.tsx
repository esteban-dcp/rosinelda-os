import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/guards";
import { PromocionesView } from "./promociones-view";

export const metadata: Metadata = { title: "Promociones · La Rosinelda" };

export default async function Page() {
  await requirePermission("promo:view");
  return <PromocionesView />;
}
