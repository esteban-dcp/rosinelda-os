import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/guards";
import { ResumenView } from "./resumen-view";

export const metadata: Metadata = { title: "Resumen · La Rosinelda" };

export default async function Page() {
  await requirePermission("dashboard:view");
  return <ResumenView />;
}
