import { connection } from "next/server";
import { db } from "@/lib/db/client";
import { createTurnosHandler } from "./turnos-response";

const handler = createTurnosHandler({ db });

/** GET /api/public/turnos: `{ preparando, listos, actualizado }` con solo números de pedido. Sin caché. */
export async function GET(req: Request) {
  await connection();
  return handler(req);
}
