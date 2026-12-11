import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/guards";
import { can } from "@/lib/auth/permissions";
import { db } from "@/lib/db/client";
import { currentTimeMs } from "@/lib/services/dashboard";
import { listKitchenOrders } from "@/lib/services/kitchen";
import { CocinaView } from "./cocina-view";

export const metadata: Metadata = { title: "Cocina · La Rosinelda" };

export default async function Page() {
  const user = await requirePermission("kitchen:view");
  const board = await listKitchenOrders({ db, now: currentTimeMs });
  return <CocinaView board={board} canUpdate={can(user.role, "kitchen:update")} />;
}
