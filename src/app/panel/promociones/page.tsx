import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/guards";
import { can } from "@/lib/auth/permissions";
import { db } from "@/lib/db/client";
import { listCategories, listProducts } from "@/lib/services/catalog";
import { listPromotions } from "@/lib/services/promotions";
import { PromocionesView } from "./promociones-view";

export const metadata: Metadata = { title: "Promociones · La Rosinelda" };

export default async function Page() {
  const user = await requirePermission("promo:view");
  const [promos, products, categories] = await Promise.all([
    listPromotions({ db }),
    listProducts({ db }),
    listCategories({ db }),
  ]);
  return (
    <PromocionesView
      promotions={promos}
      products={products.map((p) => ({ id: p.id, name: p.name, priceCents: p.priceCents, categoryId: p.categoryId, active: p.active }))}
      categories={categories.map((c) => ({ id: c.id, name: c.name }))}
      canEdit={can(user.role, "promo:edit")}
    />
  );
}
