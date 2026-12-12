/**
 * Clientes del punto de venta. Los documentos son ficticios: la validación de
 * cédula/RUC comprueba SOLO longitud y dígitos (sin dígito verificador).
 */
import { eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { customers } from "@/lib/db/schema";
import { DomainError } from "@/lib/domain/errors";

type Deps = { db: Db };

export type Customer = typeof customers.$inferSelect;

export type NewCustomerInput = { docNumber: string; name: string; email?: string | null };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_NAME = 120;

/** 10 dígitos = cédula, 13 = RUC; otra cosa es inválida. */
export function docTypeFor(docNumber: string): "cedula" | "ruc" | null {
  if (!/^\d+$/.test(docNumber)) return null;
  if (docNumber.length === 10) return "cedula";
  if (docNumber.length === 13) return "ruc";
  return null;
}

export async function findCustomerByDoc(deps: Deps, docNumber: string): Promise<Customer | null> {
  const doc = typeof docNumber === "string" ? docNumber.trim() : "";
  if (docTypeFor(doc) === null) {
    throw new DomainError("DOCUMENTO_INVALIDO", "La cédula debe tener 10 dígitos y el RUC 13 (solo números).");
  }
  const [row] = await deps.db.select().from(customers).where(eq(customers.docNumber, doc)).limit(1);
  return row ?? null;
}

/** Drizzle envuelve el error del driver ("Failed query…"): la causa real viaja en `cause`. */
function isUniqueViolation(err: unknown): boolean {
  for (let e: unknown = err, depth = 0; e && depth < 5; depth++) {
    const { message, code, cause } = e as { message?: unknown; code?: unknown; cause?: unknown };
    if (/UNIQUE|SQLITE_CONSTRAINT/i.test(`${String(message ?? "")} ${String(code ?? "")}`)) return true;
    e = cause;
  }
  return false;
}

export async function createCustomer(deps: Deps, input: NewCustomerInput): Promise<Customer> {
  const doc = typeof input?.docNumber === "string" ? input.docNumber.trim() : "";
  const docType = docTypeFor(doc);
  if (docType === null) {
    throw new DomainError("DOCUMENTO_INVALIDO", "La cédula debe tener 10 dígitos y el RUC 13 (solo números).");
  }
  const name = typeof input.name === "string" ? input.name.trim().replace(/\s+/g, " ") : "";
  if (name.length < 2 || name.length > MAX_NAME) {
    throw new DomainError("NOMBRE_REQUERIDO", `El nombre es obligatorio (2 a ${MAX_NAME} caracteres).`);
  }
  const rawEmail = typeof input.email === "string" ? input.email.trim() : "";
  if (rawEmail !== "" && (rawEmail.length > 200 || !EMAIL_RE.test(rawEmail))) {
    throw new DomainError("EMAIL_INVALIDO", "El correo no es válido.");
  }
  const existing = await findCustomerByDoc(deps, doc);
  if (existing) {
    throw new DomainError("CLIENTE_DUPLICADO", `Ya existe un cliente con el documento ${doc}: ${existing.name}.`);
  }
  try {
    const [row] = await deps.db
      .insert(customers)
      .values({ docType, docNumber: doc, name, email: rawEmail === "" ? null : rawEmail })
      .returning();
    return row;
  } catch (err) {
    // Alta simultánea con el mismo documento: gana el UNIQUE de la BD (customers_doc_number_uq).
    if (isUniqueViolation(err)) {
      const winner = await findCustomerByDoc(deps, doc);
      throw new DomainError(
        "CLIENTE_DUPLICADO",
        `Ya existe un cliente con el documento ${doc}${winner ? `: ${winner.name}` : ""}.`,
      );
    }
    throw err;
  }
}
