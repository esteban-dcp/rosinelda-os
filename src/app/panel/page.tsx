import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/guards";
import { can } from "@/lib/auth/permissions";
import { currentTimeMs, parsePreset } from "@/lib/services/dashboard";
import { ResumenView } from "./resumen-view";

export const metadata: Metadata = { title: "Resumen · La Rosinelda" };

export default async function Page({ searchParams }: PageProps<"/panel">) {
  const user = await requirePermission("dashboard:view");
  const preset = parsePreset((await searchParams).periodo);
  return <ResumenView preset={preset} nowMs={currentTimeMs()} canExport={can(user.role, "report:export")} />;
}
