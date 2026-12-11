/** Núcleo de la anulación, sin dependencias de Next (probable con BD temporal). */
import { z } from "zod";
import { can } from "@/lib/auth/permissions";
import type { SessionUser } from "@/lib/auth/session-user";
import { DomainError } from "@/lib/domain/errors";
import { voidInvoice, type Deps } from "@/lib/services/sales";

export type VoidResult =
  | { ok: true; invoiceId: string; numberLabel: string; restoredCount: number }
  | { ok: false; status: 400 | 401 | 403 | 404 | 409 | 500; message: string };

export const voidSchema = z.object({
  invoiceId: z.string().min(1).max(100),
  reason: z.string().trim().min(5, "El motivo debe tener al menos 5 caracteres.").max(300, "El motivo es demasiado largo (máx. 300)."),
});

/** `user` null = sin sesión (401). Solo quien tenga 'invoice:void' puede anular (403 si no). */
export async function voidInvoiceCore(deps: Deps, user: SessionUser | null, raw: unknown): Promise<VoidResult> {
  if (!user) return { ok: false, status: 401, message: "Tu sesión no es válida. Inicia sesión de nuevo." };
  if (!can(user.role, "invoice:void")) {
    return { ok: false, status: 403, message: "Solo un administrador puede anular facturas." };
  }
  const parsed = voidSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, status: 400, message: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  }
  try {
    const r = await voidInvoice(deps, { ...parsed.data, userId: user.id });
    return { ok: true, invoiceId: r.invoice.id, numberLabel: r.invoice.numberLabel, restoredCount: r.restored.length };
  } catch (e) {
    if (e instanceof DomainError) {
      const status = e.code === "FACTURA_NO_ENCONTRADA" ? 404 : e.code === "FACTURA_YA_ANULADA" ? 409 : 400;
      return { ok: false, status, message: e.message };
    }
    console.error("anular factura falló", e);
    return { ok: false, status: 500, message: "No se pudo anular la factura. Inténtalo de nuevo." };
  }
}
