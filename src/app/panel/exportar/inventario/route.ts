import { assertPermission, authErrorResponse } from "@/lib/auth/guards";
import { db } from "@/lib/db/client";
import { currentTimeMs } from "@/lib/services/dashboard";
import { csvResponse, exportFileName, exportInventoryCsv } from "@/lib/services/export";
import { listSupplies } from "@/lib/services/inventory";

/** GET /panel/exportar/inventario: CSV con el stock actual de cada insumo. Solo admin. */
export async function GET() {
  try {
    await assertPermission("report:export");
  } catch (e) {
    return authErrorResponse(e);
  }
  const supplies = await listSupplies({ db });
  return csvResponse(exportInventoryCsv(supplies), exportFileName("inventario", currentTimeMs()));
}
