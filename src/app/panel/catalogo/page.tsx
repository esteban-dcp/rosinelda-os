import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/guards";
import { CatalogoView } from "./catalogo-view";

export const metadata: Metadata = { title: "Catálogo · La Rosinelda" };

export default async function Page() {
  await requirePermission("catalog:view");
  return <CatalogoView />;
}
