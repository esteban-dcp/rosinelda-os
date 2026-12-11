import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/guards";
import { can } from "@/lib/auth/permissions";
import { db } from "@/lib/db/client";
import { listCategories, listProducts } from "@/lib/services/catalog";
import { CatalogoView } from "./catalogo-view";

export const metadata: Metadata = { title: "Catálogo · La Rosinelda" };

export default async function Page() {
  const user = await requirePermission("catalog:view");
  const [products, categories] = await Promise.all([listProducts({ db }), listCategories({ db })]);
  return (
    <CatalogoView
      products={products}
      categories={categories.map((c) => ({ id: c.id, name: c.name, kind: c.kind }))}
      canEdit={can(user.role, "catalog:edit")}
      canPrice={can(user.role, "price:edit")}
    />
  );
}
