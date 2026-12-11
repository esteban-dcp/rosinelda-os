/**
 * Ajustes del negocio (tabla `settings`, clave-valor). Reciben `db` para probarse con BD temporal.
 * El IVA se edita en % (hasta 2 decimales) y se guarda en puntos básicos (`iva_bps`); cambiarlo
 * solo afecta a ventas nuevas porque `sales.iva_bps` guarda el snapshot de cada venta.
 * `reorder_cover_days` (días de cobertura que busca la sugerencia de reposición) es un entero de 1 a 60.
 * `discount_max_bps` (tope de descuento manual del cajero) sigue el mismo formato: % en el formulario, bps guardados.
 * Fidelidad: `loyalty_enabled` ("1"/"0"), `loyalty_every` (entero 2 a 50) y `loyalty_reward_cap_cents` (en dólares con
 * hasta 2 decimales en el formulario, centavos guardados; como `iva_bps` con el %).
 */
import { eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db/client";
import { settings, users } from "@/lib/db/schema";
import { DomainError } from "@/lib/domain/errors";
import {
  LOYALTY_CAP_MAX_CENTS,
  LOYALTY_DEFAULT_CAP_CENTS,
  LOYALTY_DEFAULT_EVERY,
  LOYALTY_EVERY_MAX,
  LOYALTY_EVERY_MIN,
  parseLoyaltyConfig,
} from "@/lib/domain/loyalty";

export const SETTING_KEYS = [
  "business_name",
  "business_legal_name",
  "business_ruc",
  "address",
  "phone",
  "email",
  "instagram",
  "facebook",
  "hours",
  "since",
  "iva_bps",
  "discount_max_bps",
  "reorder_cover_days",
  "loyalty_enabled",
  "loyalty_every",
  "loyalty_reward_cap_cents",
  "invoice_establishment",
  "invoice_point",
  "card_reject_last4",
] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

/** Valores tal como los edita el formulario (todo texto; `iva_bps` en %). */
export type SettingsForm = Record<SettingKey, string>;

export const SETTINGS_DEFAULTS: SettingsForm = {
  business_name: "La Rosinelda",
  business_legal_name: "",
  business_ruc: "",
  address: "",
  phone: "",
  email: "",
  instagram: "",
  facebook: "",
  hours: "",
  since: "1988",
  iva_bps: "15",
  discount_max_bps: "10",
  reorder_cover_days: "7",
  loyalty_enabled: "1",
  loyalty_every: String(LOYALTY_DEFAULT_EVERY),
  loyalty_reward_cap_cents: centsToDollars(LOYALTY_DEFAULT_CAP_CENTS),
  invoice_establishment: "001",
  invoice_point: "001",
  card_reject_last4: "0000",
};

export const REORDER_COVER_DAYS_DEFAULT = 7;
export const REORDER_COVER_DAYS_MIN = 1;
export const REORDER_COVER_DAYS_MAX = 60;

/** Días de cobertura guardados (texto) → entero válido; cualquier valor ausente o corrupto cae al defecto (7). */
export function parseReorderCoverDays(raw: string | null | undefined): number {
  const n = Number(raw);
  return raw !== null && raw !== undefined && /^\d+$/.test(raw.trim()) && n >= REORDER_COVER_DAYS_MIN && n <= REORDER_COVER_DAYS_MAX
    ? n
    : REORDER_COVER_DAYS_DEFAULT;
}

export class SettingsValidationError extends DomainError {
  constructor(readonly fieldErrors: Partial<Record<string, string>>) {
    super("DATOS_INVALIDOS", "Revisa los campos marcados.");
    this.name = "SettingsValidationError";
  }
}

type Deps = { db: Db; now?: () => number };

/** centavos → dólares con 2 decimales y coma: 450 → "4,50". */
function centsToDollars(cents: number): string {
  return `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, "0")}`;
}

/** bps (entero) → texto en % sin ceros sobrantes: 1500 → "15", 1250 → "12,5". */
function bpsToPercent(bps: number): string {
  const whole = Math.floor(bps / 100);
  const frac = String(bps % 100).padStart(2, "0").replace(/0+$/, "");
  return frac ? `${whole},${frac}` : String(whole);
}

export async function getSettingsForm(deps: Deps): Promise<SettingsForm> {
  const rows = await deps.db.select().from(settings).where(inArray(settings.key, [...SETTING_KEYS]));
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const out = { ...SETTINGS_DEFAULTS };
  for (const key of SETTING_KEYS) {
    const v = map.get(key);
    if (v === undefined) continue;
    if (key === "iva_bps") {
      const n = Number(v);
      if (Number.isSafeInteger(n) && n >= 0 && n <= 3000) out.iva_bps = bpsToPercent(n);
    } else if (key === "discount_max_bps") {
      const n = Number(v);
      if (Number.isSafeInteger(n) && n >= 0 && n <= 10000) out.discount_max_bps = bpsToPercent(n);
    } else if (key === "reorder_cover_days") {
      out.reorder_cover_days = String(parseReorderCoverDays(v));
    } else if (key === "loyalty_enabled" || key === "loyalty_every" || key === "loyalty_reward_cap_cents") {
      // Valores ausentes o corruptos caen al defecto (igual que al vender en modo no estricto).
      const cfg = parseLoyaltyConfig(new Map([[key, v]]));
      if (key === "loyalty_enabled") out.loyalty_enabled = cfg.enabled ? "1" : "0";
      else if (key === "loyalty_every") out.loyalty_every = String(cfg.every);
      else out.loyalty_reward_cap_cents = centsToDollars(cfg.capCents);
    } else {
      out[key] = v;
    }
  }
  return out;
}

const text = (label: string, max: number, required: boolean) =>
  z
    .string()
    .trim()
    .max(max, `${label}: máximo ${max} caracteres.`)
    .refine((v) => !required || v.length > 0, `${label} es obligatorio.`);

const digits = (label: string, n: number) =>
  z
    .string()
    .trim()
    .regex(new RegExp(`^\\d{${n}}$`), `${label} debe tener exactamente ${n} dígitos.`);

/** Devuelve la cadena a guardar (para `iva_bps`, los bps como texto). */
function schemaFor(key: SettingKey, currentYear: number): z.ZodType<string> {
  switch (key) {
    case "business_name":
      return text("El nombre comercial", 80, true);
    case "business_legal_name":
      return text("La razón social", 120, true);
    case "business_ruc":
      return digits("El RUC", 13);
    case "address":
      return text("La dirección", 200, false);
    case "phone":
      return text("El teléfono", 30, false).regex(/^[0-9 ()+\-.]*$/, "El teléfono solo admite números, espacios y + - ( ) .");
    case "email":
      return z
        .string()
        .trim()
        .max(120, "El correo: máximo 120 caracteres.")
        .refine((v) => v === "" || z.email().safeParse(v).success, "Ingresa un correo válido.");
    case "instagram":
      return z
        .string()
        .trim()
        .regex(/^([A-Za-z0-9._]{1,30})?$/, "Solo el usuario, sin @ ni URL (letras, números, punto o guion bajo).");
    case "facebook":
      return z
        .string()
        .trim()
        .regex(/^([A-Za-z0-9._-]{1,50})?$/, "Solo el usuario o página, sin @ ni URL.");
    case "hours":
      return text("El horario", 60, false);
    case "since":
      return z
        .string()
        .trim()
        .regex(/^\d{4}$/, "Ingresa un año de 4 dígitos.")
        .refine((v) => Number(v) >= 1900 && Number(v) <= currentYear, `El año debe estar entre 1900 y ${currentYear}.`);
    case "invoice_establishment":
      return digits("El establecimiento", 3);
    case "invoice_point":
      return digits("El punto de emisión", 3);
    case "iva_bps":
      return z
        .string()
        .trim()
        .regex(/^\d{1,2}([.,]\d{1,2})?$/, "Ingresa un porcentaje con hasta 2 decimales (ej. 15 o 12,5).")
        .transform((v) => {
          const [w, f = ""] = v.replace(",", ".").split(".");
          return Number(w) * 100 + Number(f.padEnd(2, "0"));
        })
        .refine((bps) => bps <= 3000, "El IVA debe estar entre 0 % y 30 %.")
        .transform(String);
    case "discount_max_bps":
      return z
        .string()
        .trim()
        .regex(/^\d{1,3}([.,]\d{1,2})?$/, "Ingresa un porcentaje con hasta 2 decimales (ej. 10 o 7,5).")
        .transform((v) => {
          const [w, f = ""] = v.replace(",", ".").split(".");
          return Number(w) * 100 + Number(f.padEnd(2, "0"));
        })
        .refine((bps) => bps <= 10000, "El tope de descuento debe estar entre 0 % y 100 %.")
        .transform(String);
    case "reorder_cover_days":
      return z
        .string()
        .trim()
        .regex(/^\d{1,2}$/, "Ingresa un número entero de días (1 a 60).")
        .refine((v) => Number(v) >= REORDER_COVER_DAYS_MIN && Number(v) <= REORDER_COVER_DAYS_MAX, "Los días de cobertura deben estar entre 1 y 60.")
        .transform((v) => String(Number(v)));
    case "loyalty_enabled":
      return z.enum(["1", "0"], { error: "Elige si el programa está activado o desactivado." });
    case "loyalty_every":
      return z
        .string()
        .trim()
        .regex(/^\d{1,2}$/, `Ingresa un número entero de compras (${LOYALTY_EVERY_MIN} a ${LOYALTY_EVERY_MAX}).`)
        .refine(
          (v) => Number(v) >= LOYALTY_EVERY_MIN && Number(v) <= LOYALTY_EVERY_MAX,
          `Las compras por premio deben estar entre ${LOYALTY_EVERY_MIN} y ${LOYALTY_EVERY_MAX}.`,
        )
        .transform((v) => String(Number(v)));
    case "loyalty_reward_cap_cents":
      return z
        .string()
        .trim()
        .regex(/^\d{1,4}([.,]\d{1,2})?$/, "Ingresa un monto en dólares con hasta 2 decimales (ej. 4,50).")
        .transform((v) => {
          const [w, f = ""] = v.replace(",", ".").split(".");
          return Number(w) * 100 + Number(f.padEnd(2, "0"));
        })
        .refine((c) => c <= LOYALTY_CAP_MAX_CENTS, "El tope debe estar entre $0,00 y $9.999,99.")
        .transform(String);
    case "card_reject_last4":
      return z
        .string()
        .transform((v) => v.split(",").map((s) => s.trim()))
        .refine((l) => l.length > 0 && l.every((s) => /^\d{4}$/.test(s)), "Ingresa al menos un valor; cada uno de 4 dígitos, separados por comas.")
        .refine((l) => new Set(l).size === l.length, "Hay valores repetidos.")
        .transform((l) => l.join(","));
  }
}

/** Valida el parche completo SIN tocar la BD; devuelve claves → valor a guardar. */
function validatePatch(patch: unknown, currentYear: number): Map<SettingKey, string> {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
    throw new DomainError("DATOS_INVALIDOS", "Datos inválidos.");
  }
  const errors: Record<string, string> = {};
  const clean = new Map<SettingKey, string>();
  for (const [key, raw] of Object.entries(patch)) {
    if (!(SETTING_KEYS as readonly string[]).includes(key)) {
      errors[key] = "Ajuste desconocido.";
      continue;
    }
    const value = typeof raw === "number" ? String(raw) : raw;
    const parsed = schemaFor(key as SettingKey, currentYear).safeParse(value);
    if (parsed.success) clean.set(key as SettingKey, parsed.data);
    else errors[key] = parsed.error.issues[0]?.message ?? "Valor inválido.";
  }
  if (Object.keys(errors).length) throw new SettingsValidationError(errors);
  if (clean.size === 0) throw new DomainError("DATOS_INVALIDOS", "No hay cambios que guardar.");
  return clean;
}

/** Guarda el parche en UNA transacción (todo o nada). Solo un administrador activo puede hacerlo. */
export async function updateSettings(deps: Deps, patch: unknown, userId: string): Promise<SettingsForm> {
  const year = new Date((deps.now ?? Date.now)()).getFullYear();
  const clean = validatePatch(patch, year);
  await deps.db.transaction(async (tx) => {
    const [u] = await tx.select({ role: users.role, active: users.active }).from(users).where(eq(users.id, userId));
    if (!u || !u.active || u.role !== "admin") {
      throw new DomainError("USUARIO_INVALIDO", "Solo un administrador activo puede cambiar los ajustes.");
    }
    for (const [key, value] of clean) {
      await tx
        .insert(settings)
        .values({ key, value })
        .onConflictDoUpdate({ target: settings.key, set: { value: sql`excluded.value` } });
    }
  });
  return getSettingsForm(deps);
}
