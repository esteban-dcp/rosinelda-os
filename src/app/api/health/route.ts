import { connection } from "next/server";
import { healthResponse } from "@/lib/api/public-api";
import { db } from "@/lib/db/client";

/** GET /api/health: 200 si la BD responde, 503 si no. Nunca cacheado. */
export async function GET() {
  await connection();
  return healthResponse(db);
}
