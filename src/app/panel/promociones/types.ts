import type { PromoResult } from "./promociones-core";

export type PromoActionResult = PromoResult;
export type PromoProduct = { id: string; name: string; priceCents: number; categoryId: string; active: boolean };
export type PromoCategory = { id: string; name: string };
