import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/guards";
import { currentTimeMs, parsePreset } from "@/lib/services/dashboard";
import { ResumenView } from "./resumen-view";

export const metadata: Metadata = { title: "Resumen · La Rosinelda" };

export default async function Page({ searchParams }: PageProps<"/panel">) {
  await requirePermission("dashboard:view");
  const preset = parsePreset((await searchParams).periodo);
  return <ResumenView preset={preset} nowMs={currentTimeMs()} />;
}
