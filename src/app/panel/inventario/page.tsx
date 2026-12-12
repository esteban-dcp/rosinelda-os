import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/guards";
import { can } from "@/lib/auth/permissions";
import { currentTimeMs } from "@/lib/services/dashboard";
import { InventarioView } from "./inventario-view";
import { parseParams } from "./list-params";

export const metadata: Metadata = { title: "Inventario · La Rosinelda" };

export default async function Page({ searchParams }: PageProps<"/panel/inventario">) {
  const user = await requirePermission("inventory:view");
  return <InventarioView params={parseParams(await searchParams)} canEdit={can(user.role, "inventory:edit")} canExport={can(user.role, "report:export")} nowMs={currentTimeMs()} />;
}
