/**
 * Interpreta el texto libre de horario de Ajustes ("L–D 9:00–19:00", "Lunes a viernes 9h00 - 18h00;
 * sábados 10:00 a 20:00", "Todos los días de 9 a 19") y calcula si el local está abierto en hora de
 * Guayaquil. Si el texto no se entiende devuelve null y la UI no muestra estado (nunca inventa).
 */

export interface HoursRule {
  /** 0 = domingo … 6 = sábado. */
  days: number[];
  /** Minutos desde medianoche. */
  open: number;
  close: number;
}

export interface OpenState {
  open: boolean;
  /** "19:00": hora de cierre de hoy si está abierto, o de apertura próxima si está cerrado. */
  at: string | null;
  /** Solo si está cerrado y abre otro día: nombre del día. */
  day: string | null;
}

const DAY_NAMES = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

const strip = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** Token de día → índice (0 dom). "M" es martes; miércoles se escribe "X" o "Mi". */
function dayIndex(tok: string): number | null {
  const t = tok.replace(/\.$/, "");
  if (/^(l|lu|lun|lunes)$/.test(t)) return 1;
  if (/^(m|ma|mar|martes)$/.test(t)) return 2;
  if (/^(x|mi|mie|mier|miercoles)$/.test(t)) return 3;
  if (/^(j|ju|jue|jueves)$/.test(t)) return 4;
  if (/^(v|vi|vie|viernes)$/.test(t)) return 5;
  if (/^(s|sa|sab|sabado|sabados)$/.test(t)) return 6;
  if (/^(d|do|dom|domingo|domingos)$/.test(t)) return 0;
  return null;
}

function parseDays(raw: string): number[] | null {
  const s = raw.trim().replace(/^de\s+/, "");
  if (!s || /todos los dias|diario|toda la semana/.test(s)) return [0, 1, 2, 3, 4, 5, 6];
  const out = new Set<number>();
  for (const part of s.split(/\s*(?:,|\by\b)\s*/).filter(Boolean)) {
    const range = part.match(/^([a-z.]+)(?:\s*[-–—]\s*|\s+al?\s+)([a-z.]+)$/);
    if (range) {
      const a = dayIndex(range[1]!);
      const b = dayIndex(range[2]!);
      if (a === null || b === null) return null;
      // Rango circular en orden lunes→domingo (L–D incluye el domingo).
      for (let i = a, n = 0; n < 7; i = (i + 1) % 7, n++) {
        out.add(i);
        if (i === b) break;
      }
      continue;
    }
    const one = dayIndex(part);
    if (one === null) return null;
    out.add(one);
  }
  return out.size ? [...out].sort() : null;
}

function parseTime(raw: string): number | null {
  const m = raw.trim().match(/^(\d{1,2})(?:\s*[:h.]\s*(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?\s*h?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  const ap = m[3]?.replace(/\./g, "");
  if (ap === "pm" && h < 12) h += 12;
  if (ap === "am" && h === 12) h = 0;
  if (h > 24 || min > 59) return null;
  return h * 60 + min;
}

const TIME = String.raw`\d{1,2}(?:\s*[:h.]\s*\d{2})?\s*(?:am|pm|a\.m\.|p\.m\.)?\s*h?`;
const SEGMENT = new RegExp(String.raw`^(.*?)\s*(?:de\s+)?(${TIME})(?:\s*[-–—]\s*|\s+(?:a|hasta)\s+)(${TIME})$`);

export function parseHours(text: string): HoursRule[] | null {
  const s = strip(text).trim();
  if (!s) return null;
  const rules: HoursRule[] = [];
  for (const seg of s.split(/\s*[;\n|]\s*/).filter(Boolean)) {
    const m = seg.replace(/[:]\s*$/, "").match(SEGMENT);
    if (!m) return null;
    const days = parseDays(m[1]!.replace(/[:,]\s*$/, ""));
    const open = parseTime(m[2]!);
    const close = parseTime(m[3]!);
    if (!days || open === null || close === null || close <= open) return null;
    rules.push({ days, open, close });
  }
  return rules.length ? rules : null;
}

const fmt = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** Día de la semana y minuto del día en Guayaquil (UTC−5, sin horario de verano). */
export function guayaquilClock(nowMs: number): { day: number; minute: number } {
  const d = new Date(nowMs - 5 * 60 * 60 * 1000);
  return { day: d.getUTCDay(), minute: d.getUTCHours() * 60 + d.getUTCMinutes() };
}

export function openState(rules: HoursRule[], nowMs: number): OpenState {
  const { day, minute } = guayaquilClock(nowMs);
  const today = rules.filter((r) => r.days.includes(day));
  const current = today.find((r) => minute >= r.open && minute < r.close);
  if (current) return { open: true, at: fmt(current.close), day: null };
  const later = today.filter((r) => r.open > minute).sort((a, b) => a.open - b.open)[0];
  if (later) return { open: false, at: fmt(later.open), day: null };
  for (let i = 1; i <= 7; i++) {
    const d = (day + i) % 7;
    const next = rules.filter((r) => r.days.includes(d)).sort((a, b) => a.open - b.open)[0];
    if (next) return { open: false, at: fmt(next.open), day: i === 1 ? "mañana" : DAY_NAMES[d]! };
  }
  return { open: false, at: null, day: null };
}
