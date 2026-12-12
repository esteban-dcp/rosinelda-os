import { assertPermission, authErrorResponse } from "@/lib/auth/guards";
import { db } from "@/lib/db/client";
import { currentTimeMs } from "@/lib/services/dashboard";
import { csvResponse, exportFileName, exportShoppingCsv } from "@/lib/services/export";
import { getReorderSuggestions } from "@/lib/services/inventory";

/** GET /panel/exportar/compras: CSV de la lista de compras (sugerencia de reposición). Solo admin. */
export async function GET() {
  try {
    await assertPermission("report:export");
  } catch (e) {
    return authErrorResponse(e);
  }
  const nowMs = currentTimeMs();
  const suggestions = await getReorderSuggestions({ db }, nowMs);
  return csvResponse(exportShoppingCsv(suggestions), exportFileName("compras", nowMs));
}
