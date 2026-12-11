import { connection } from "next/server";
import { promotionsResponse } from "@/lib/api/public-api";
import { db } from "@/lib/db/client";

/** GET /api/public/promotions: promociones vigentes marcadas para el sitio, solo lectura. */
export async function GET() {
  await connection();
  return promotionsResponse(db);
}
