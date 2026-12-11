import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/guards";
import { AjustesView } from "./ajustes-view";

export const metadata: Metadata = { title: "Ajustes · La Rosinelda" };

export default async function Page() {
  await requirePermission("settings:edit");
  return <AjustesView />;
}
