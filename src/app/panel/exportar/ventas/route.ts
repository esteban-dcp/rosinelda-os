import type { NextRequest } from "next/server";
import { assertPermission, authErrorResponse } from "@/lib/auth/guards";
import { db } from "@/lib/db/client";
import { currentTimeMs } from "@/lib/services/dashboard";
import { csvResponse, exportFileName, exportSalesCsv, resolveExportRange } from "@/lib/services/export";

/** GET /panel/exportar/ventas?desde=AAAA-MM-DD&hasta=AAAA-MM-DD (o ?periodo=hoy|ayer|7dias|mes): CSV de ventas. Solo admin. */
export async function GET(request: NextRequest) {
  try {
    await assertPermission("report:export");
  } catch (e) {
    return authErrorResponse(e);
  }
  const q = request.nextUrl.searchParams;
  const nowMs = currentTimeMs();
  const r = resolveExportRange({ desde: q.get("desde") ?? undefined, hasta: q.get("hasta") ?? undefined, periodo: q.get("periodo") ?? undefined }, nowMs);
  if (!r.ok) return Response.json({ error: r.error }, { status: 400 });
  const { csv } = await exportSalesCsv({ db }, r.value.range);
  return csvResponse(csv, exportFileName("ventas", nowMs));
}
