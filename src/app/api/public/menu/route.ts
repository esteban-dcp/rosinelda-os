import { connection } from "next/server";
import { menuResponse } from "@/lib/api/public-api";
import { db } from "@/lib/db/client";

/** GET /api/public/menu: carta pública (categorías con productos activos), solo lectura. */
export async function GET() {
  await connection();
  return menuResponse(db);
}
