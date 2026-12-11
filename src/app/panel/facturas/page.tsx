import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/guards";
import { FacturasView } from "./facturas-view";
import { parseFilters } from "./list-params";

export const metadata: Metadata = { title: "Facturas · La Rosinelda" };

export default async function Page({ searchParams }: PageProps<"/panel/facturas">) {
  await requirePermission("invoice:view");
  return <FacturasView filters={parseFilters(await searchParams)} />;
}
