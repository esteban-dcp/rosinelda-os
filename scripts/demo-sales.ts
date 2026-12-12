/**
 * Generador del historial demo de ventas (~14 días). NO escribe filas a mano: todo pasa por los servicios
 * de producción con el reloj inyectado (`deps.now`): `receiveStock`, `createSale` (factura, pago, stock,
 * movimientos, canje de fidelidad), `advanceFulfillment`, `voidInvoice` y `adjustStock`.
 * Determinista: misma semilla + mismo `nowMs` + mismo catálogo = mismas ventas y totales.
 * Sin efectos al importarlo (la CLI es scripts/seed-demo-sales.ts); recibe la `Db` por parámetro.
 */
import { count, eq, sql } from "drizzle-orm";
import type { Db } from "../src/lib/db/client";
import {
  customers,
  products,
  promotions,
  recipeItems,
  sales,
  settings,
  supplies,
  users,
} from "../src/lib/db/schema";
import type { ManualDiscountInput } from "../src/lib/domain/discount";
import { docTypeFor } from "../src/lib/services/customers";
import { computeTotals, type Promotion } from "../src/lib/domain/totals";
import { dayRangeGuayaquil, GUAYAQUIL_OFFSET_MS, guayaquilDay } from "../src/lib/services/dashboard";
import { RECOMMENDED_BACKDATE_DAYS } from "./backdate";
import { advanceFulfillment } from "../src/lib/services/kitchen";
import { adjustStock, getLowStockSupplies, receiveStock } from "../src/lib/services/inventory";
import { getLoyaltyStatus, loadLoyaltyConfig } from "../src/lib/services/loyalty";
import { createSale, voidInvoice, type PaymentInput } from "../src/lib/services/sales";

export const DEFAULT_SEED = 20261211;
export const DEFAULT_DAYS = 14;

const DAY_MS = 86_400_000;
const MIN_MS = 60_000;

// ───────────── PRNG (mulberry32) ─────────────
type Rng = {
  next: () => number;
  int: (a: number, b: number) => number;
  chance: (p: number) => boolean;
  pick: <T>(items: readonly T[]) => T;
  weighted: <T>(items: readonly (readonly [T, number])[]) => T;
  shuffle: <T>(items: readonly T[]) => T[];
};

function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1));
  const weighted = <T>(items: readonly (readonly [T, number])[]): T => {
    const total = items.reduce((s, [, w]) => s + w, 0);
    let r = next() * total;
    for (const [v, w] of items) {
      r -= w;
      if (r < 0) return v;
    }
    return items[items.length - 1][0];
  };
  return {
    next,
    int,
    chance: (p) => next() < p,
    pick: (items) => items[int(0, items.length - 1)],
    weighted,
    shuffle: (items) => {
      const out = [...items];
      for (let i = out.length - 1; i > 0; i--) {
        const j = int(0, i);
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
  };
}

// ───────────── catálogo (nombres del seed) ─────────────
const FLAVORS: [string, number][] = [
  ["Guanábana con mora", 26],
  ["Maracuyá", 17],
  ["Mora", 11],
  ["Chocolate", 9],
  ["Coco", 8],
  ["Fresa", 8],
  ["Vainilla", 7],
  ["Taxo", 5],
  ["Nuez", 4],
  ["Naranjilla", 3],
  ["Tomate de árbol", 2],
];
const CONES: [string, number, number][] = [
  // nombre, peso, máximo de bolas (mismos topes que el armador del POS)
  ["Cono simple", 40, 2],
  ["Cono doble", 35, 3],
  ["Barquillo", 25, 3],
];
const TOPPINGS: [string, number][] = [
  ["Sirope de chocolate", 30],
  ["Grageas", 22],
  ["Crema chantilly", 18],
  ["Sirope de fresa", 14],
  ["Nueces", 10],
  ["Frutas picadas", 6],
];
const COPAS: [string, number][] = [
  ["Copa Rosinelda", 22],
  ["Copa Tropical", 14],
  ["Copa Amor", 14],
  ["Copa Mix", 10],
  ["Banana Split", 8],
  ["Copa Frisky", 8],
  ["Copa Payaso", 6],
  ["Fresas con crema", 5],
  ["Ensalada de frutas", 5],
  ["Duraznos con crema", 4],
  ["Afogato", 4],
];
const DRINKS: [string, number][] = [
  ["Café", 18],
  ["Mocaccino", 10],
  ["Late frío", 10],
  ["Granizado natural", 12],
  ["Granizados de sabores", 8],
  ["Frozen de sabores", 10],
  ["Jugo natural", 10],
  ["Batido", 10],
  ["Agua", 12],
];
const FOOD: [string, number][] = [
  ["Sánduches", 16],
  ["Crepes", 14],
  ["Waffles", 14],
  ["Desayuno", 14],
];
const PALO = "Helados de palo";
/** Insumo que el conteo físico de cierre deja en 0: "Helados de palo" queda agotado en el POS. */
const SOLD_OUT_SUPPLY = "Palitos";
const LOYALTY_COPA = "Copa Rosinelda";

const DEMO_CUSTOMERS = [
  { key: "A", docNumber: "1000000101", name: "Camila Andrade (demo)", email: "camila.andrade@rosinelda.test", phone: "0990000101", purchases: 9 },
  { key: "B", docNumber: "1000000102", name: "Mateo Cevallos (demo)", email: "mateo.cevallos@rosinelda.test", phone: "0990000102", purchases: 10 },
  // 10 compras, la 11.ª canjea el premio y 1 más: ciclo actual 2/10, premio ya canjeado.
  { key: "C", docNumber: "1000000103", name: "Valentina Morales (demo)", email: "valentina.morales@rosinelda.test", phone: "0990000103", purchases: 12 },
  { key: "D", docNumber: "1000000104", name: "Sebastián Torres (demo)", email: "sebastian.torres@rosinelda.test", phone: "0990000104", purchases: 3 },
  { key: "E", docNumber: "1000000105", name: "Daniela Pazmiño (demo)", email: "daniela.pazmino@rosinelda.test", phone: "0990000105", purchases: 6 },
] as const;
const REDEEM_AT_PURCHASE = 11; // la venta nº 11 del cliente "C" canjea

const DISCOUNT_REASONS = [
  "Cliente frecuente",
  "Cortesía por demora en el pedido",
  "Helado derretido, se compensa",
  "Cumpleaños del cliente",
  "Compra de varios helados",
];
const VOID_REASONS = [
  "Error de digitación del cajero",
  "El cliente se arrepintió del pedido",
  "Cobro duplicado por error en caja",
];

const HOUR_WEIGHTS: [number, number][] = [
  [9, 3],
  [10, 4],
  [11, 6],
  [12, 10],
  [13, 10],
  [14, 6],
  [15, 4],
  [16, 8],
  [17, 9],
  [18, 5],
];

// ───────────── tipos del plan ─────────────
type CustomerKey = "CF" | (typeof DEMO_CUSTOMERS)[number]["key"];
type Kitchen = "historic" | "preparing" | "ready";

type PlannedSale = {
  ts: number;
  customer: CustomerKey;
  cashier: "cajero" | "admin";
  /** productId → cantidad (ya fundido, igual que el carrito del POS). */
  lines: Map<string, number>;
  manual?: ManualDiscountInput;
  loyaltyProductId?: string;
  method: PaymentInput["method"];
  last4?: string;
  reference?: string;
  /** Intento previo de tarjeta rechazada (0000) y reintento con el método real, como en el POS. */
  rejectFirst: boolean;
  voidReason?: string;
  kitchen: Kitchen;
};

export type DemoOptions = {
  db: Db;
  /** "Ahora" del generador (epoch ms); la CLI usa Date.now(). */
  nowMs: number;
  seed?: number;
  days?: number;
  /** Permite generar aunque ya existan ventas. */
  force?: boolean;
  /** Mensajes de progreso. */
  log?: (msg: string) => void;
};

export type DemoSummary = {
  seed: number;
  days: number;
  sales: { completed: number; voided: number; totalCents: number; avgTicketCents: number; discountedByManual: number; withPromotion: number };
  firstSaleAt: number;
  lastSaleAt: number;
  byPayment: Record<"efectivo" | "tarjeta" | "transferencia", { count: number; totalCents: number }>;
  rejectedCardAttempts: number;
  topFlavors: { name: string; qty: number }[];
  customers: { name: string; purchases: number; redeemed: number; available: number; cycle: number; every: number }[];
  receipts: number;
  lowSupplies: { name: string; stockQty: number; minQty: number; unit: string }[];
  kitchen: Record<"en_preparacion" | "lista" | "entregada", number>;
};

export class DemoSalesError extends Error {}

// ───────────── utilidades ─────────────
const localHour = (ts: number) => Math.floor((((ts - GUAYAQUIL_OFFSET_MS) % DAY_MS) + DAY_MS) % DAY_MS / 3_600_000);
/** 0 = domingo … 6 = sábado, del día de Guayaquil. */
const weekdayOf = (ts: number) => new Date(`${guayaquilDay(ts)}T12:00:00Z`).getUTCDay();
const ceilTo = (n: number, step: number) => Math.ceil(n / step) * step;

export async function countSales(db: Db): Promise<number> {
  const [r] = await db.select({ n: count() }).from(sales);
  return r?.n ?? 0;
}

// ───────────── generador ─────────────
export async function generateDemoSales(opts: DemoOptions): Promise<DemoSummary> {
  const { db, nowMs } = opts;
  const seed = opts.seed ?? DEFAULT_SEED;
  const days = opts.days ?? DEFAULT_DAYS;
  const log = opts.log ?? (() => {});
  const rng = makeRng(seed);
  const at = (ms: number) => ({ db, now: () => ms });

  if (!opts.force && (await countSales(db)) > 0) {
    throw new DemoSalesError("La base ya tiene ventas: no se genera el historial demo. Usa --force para añadirlo igualmente.");
  }

  // ── Catálogo y ajustes (todo viene de la BD sembrada) ──
  const userRows = await db.select().from(users);
  const admin = userRows.find((u) => u.role === "admin" && u.active);
  const cajero = userRows.find((u) => u.role === "cajero" && u.active);
  if (!admin || !cajero) throw new DemoSalesError("Faltan los usuarios administrador y cajero: ejecuta `pnpm db:seed` primero.");

  const prodRows = await db
    .select({ id: products.id, name: products.name, priceCents: products.priceCents, categoryId: products.categoryId })
    .from(products);
  const productByName = new Map(prodRows.map((p) => [p.name, p]));
  const productById = new Map(prodRows.map((p) => [p.id, p]));
  const need = (name: string) => {
    const p = productByName.get(name);
    if (!p) throw new DemoSalesError(`Falta el producto "${name}": el catálogo no es el del seed (ejecuta \`pnpm db:seed\`).`);
    return p;
  };
  for (const name of [
    ...FLAVORS.map(([n]) => n),
    ...CONES.map(([n]) => n),
    ...TOPPINGS.map(([n]) => n),
    ...COPAS.map(([n]) => n),
    ...DRINKS.map(([n]) => n),
    ...FOOD.map(([n]) => n),
    PALO,
  ]) {
    need(name);
  }

  const settingRows = await db.select().from(settings);
  const cfg = new Map(settingRows.map((r) => [r.key, r.value]));
  const ivaBps = Number(cfg.get("iva_bps"));
  if (!Number.isSafeInteger(ivaBps)) throw new DemoSalesError('Falta el ajuste "iva_bps": ejecuta `pnpm db:seed`.');
  const loyaltyCfg = await loadLoyaltyConfig(db);

  const promoRows = await db.select().from(promotions);
  const promos: Promotion[] = promoRows
    .filter((p) => p.active)
    .map((p) => ({
      id: p.id,
      name: p.name,
      kind: p.kind,
      value: p.value,
      scope: p.scope,
      productId: p.productId ?? undefined,
      categoryId: p.categoryId ?? undefined,
      startsAt: p.startsAt,
      endsAt: p.endsAt,
      active: p.active,
    }));

  const supplyRows = await db.select().from(supplies);
  const recipeRows = await db.select().from(recipeItems);
  const recipeOf = new Map<string, { supplyId: string; qty: number }[]>();
  for (const r of recipeRows) {
    const l = recipeOf.get(r.productId) ?? [];
    l.push({ supplyId: r.supplyId, qty: r.qty });
    recipeOf.set(r.productId, l);
  }

  // ── Clientes de prueba (ficticios); si ya existen, se reutilizan ──
  const periodStart = dayRangeGuayaquil(nowMs - (days - 1) * DAY_MS).from;
  // El "Stock inicial" debe ser anterior al periodo (seed --backdate-days 15); si no, el historial no es cronológico.
  const [initial] = await rows(db, `SELECT min(created_at) AS t FROM stock_movements WHERE ref_type = 'seed'`);
  if (initial?.t != null && n(initial.t) >= periodStart) {
    log(`Aviso: el "Stock inicial" es posterior al inicio del periodo; use \`pnpm db:seed --reset --backdate-days ${RECOMMENDED_BACKDATE_DAYS}\` para un historial cronológico.`);
  }
  const customerId = new Map<CustomerKey, string>();
  const [cf] = await db.select().from(customers).where(eq(customers.docNumber, "9999999999999"));
  if (!cf) throw new DemoSalesError('No existe el cliente "Consumidor final": ejecuta `pnpm db:seed`.');
  customerId.set("CF", cf.id);
  for (const c of DEMO_CUSTOMERS) {
    const docType = docTypeFor(c.docNumber)!;
    const [exists] = await db.select().from(customers).where(eq(customers.docNumber, c.docNumber));
    if (exists) {
      customerId.set(c.key, exists.id);
      continue;
    }
    const [row] = await db
      .insert(customers)
      .values({ docType, docNumber: c.docNumber, name: c.name, email: c.email, phone: c.phone, createdAt: periodStart })
      .returning({ id: customers.id });
    customerId.set(c.key, row.id);
  }

  // ── 1. Horario de ventas: picos 12–14 h y 16–18 h, fines de semana más fuertes ──
  const slots: number[] = [];
  // Referencia "de hoy": el instante actual o el cierre (18:58) si ya cerró; así nada queda fuera de 9:00–19:00.
  const todayStart = dayRangeGuayaquil(nowMs).from;
  const refMs = Math.min(nowMs, todayStart + 18 * 3_600_000 + 58 * MIN_MS);
  const regularLimit = refMs - 45 * MIN_MS; // lo de hoy queda antes de los 3 pedidos de cocina
  for (let k = days - 1; k >= 0; k--) {
    const dayStart = dayRangeGuayaquil(nowMs - k * DAY_MS).from;
    const wd = weekdayOf(dayStart + 12 * 3_600_000);
    const weekend = wd === 0 || wd === 6;
    const base = weekend ? 15 : wd === 5 ? 10 : 8;
    const n = base + rng.int(-2, 2);
    for (let i = 0; i < n; i++) {
      const h = rng.weighted(HOUR_WEIGHTS);
      const ts = dayStart + h * 3_600_000 + rng.int(0, 59) * MIN_MS + rng.int(0, 59) * 1000;
      if (ts <= regularLimit) slots.push(ts);
    }
  }
  slots.sort((a, b) => a - b);

  const plan: PlannedSale[] = slots.map((ts) => ({
    ts,
    customer: "CF",
    cashier: rng.chance(0.15) ? "admin" : "cajero",
    lines: new Map(),
    method: "efectivo",
    rejectFirst: false,
    kitchen: "historic",
  }));

  // ── 2. Clientes de prueba con progreso de fidelidad variado ──
  const free = rng.shuffle(plan.map((_, i) => i));
  for (const c of DEMO_CUSTOMERS) {
    const mine = free.splice(0, c.purchases).sort((a, b) => a - b);
    if (mine.length < c.purchases) throw new DemoSalesError("No hay suficientes ventas para repartir a los clientes de prueba.");
    mine.forEach((idx) => (plan[idx].customer = c.key));
  }

  // ── 3. Carritos (una línea por componente, como el armador de helados del POS) ──
  const addLine = (m: Map<string, number>, name: string, q: number) => {
    const id = need(name).id;
    m.set(id, (m.get(id) ?? 0) + q);
  };
  const scoops = (m: Map<string, number>, n: number) => {
    for (let i = 0; i < n; i++) addLine(m, rng.weighted(FLAVORS), 1);
  };
  const buildCone = (m: Map<string, number>) => {
    const [name, , cap] = rng.weighted(CONES.map((c) => [c, c[1]] as const));
    addLine(m, name, 1);
    scoops(m, rng.int(1, cap));
    if (rng.chance(0.25)) addLine(m, rng.weighted(TOPPINGS), 1);
  };
  const buildCart = (hour: number, weekend: boolean): Map<string, number> => {
    const m = new Map<string, number>();
    const morning = hour < 12;
    const kind = rng.weighted<string>([
      ["cono", 34],
      ["copa", weekend ? 30 : 22],
      ["bolas", 7],
      ["bebida", morning ? 26 : 14],
      ["comida", morning ? 16 : 7],
      ["palo", 5],
      ["combo", 9],
    ]);
    switch (kind) {
      case "cono": {
        const builds = rng.weighted([[1, 60], [2, 28], [3, 12]] as const);
        for (let i = 0; i < builds; i++) buildCone(m);
        break;
      }
      case "copa":
        addLine(m, rng.weighted(COPAS), rng.weighted([[1, 70], [2, 25], [3, 5]] as const));
        break;
      case "bolas":
        scoops(m, rng.int(1, 3));
        break;
      case "bebida":
        addLine(m, rng.weighted(DRINKS), rng.weighted([[1, 75], [2, 25]] as const));
        break;
      case "comida":
        addLine(m, rng.weighted(FOOD), rng.weighted([[1, 75], [2, 25]] as const));
        if (rng.chance(0.5)) addLine(m, "Café", 1);
        break;
      case "palo":
        addLine(m, PALO, rng.int(1, 4));
        break;
      default:
        addLine(m, rng.weighted(COPAS), 1);
        addLine(m, rng.weighted(DRINKS), 1);
    }
    return m;
  };
  for (const p of plan) {
    const wd = weekdayOf(p.ts);
    p.lines = buildCart(localHour(p.ts), wd === 0 || wd === 6);
  }

  // La venta nº REDEEM_AT_PURCHASE del cliente "C" canjea una Copa Rosinelda gratis.
  const redeemOwner = DEMO_CUSTOMERS.find((c) => c.key === "C")!;
  const redeemSale = plan.filter((p) => p.customer === redeemOwner.key)[REDEEM_AT_PURCHASE - 1];
  addLine(redeemSale.lines, LOYALTY_COPA, 1);
  redeemSale.loyaltyProductId = need(LOYALTY_COPA).id;

  // ── 4. Pagos: ≈55 % efectivo, ≈30 % tarjeta, ≈15 % transferencia; algunas tarjetas rechazadas antes ──
  for (const p of plan) {
    p.method = rng.weighted<PaymentInput["method"]>([["efectivo", 55], ["tarjeta", 30], ["transferencia", 15]]);
    if (p.method === "tarjeta") p.last4 = String(rng.int(1, 9999)).padStart(4, "0");
    if (p.method === "transferencia") p.reference = `TRF-${String(rng.int(10_000_000, 99_999_999))}`;
    p.rejectFirst = p.method !== "transferencia" && rng.chance(0.05);
  }

  // ── 5. Descuentos manuales pequeños (cajero hasta 10 %; el administrador, por monto) ──
  const discountable = plan
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => !p.loyaltyProductId && p.lines.size >= 2);
  const discountPicks = rng.shuffle(discountable).slice(0, 4);
  discountPicks.forEach(({ p }, n) => {
    const reason = DISCOUNT_REASONS[(n + rng.int(0, 1)) % DISCOUNT_REASONS.length];
    if (n % 2 === 0) {
      p.manual = { kind: "percent", bps: rng.pick([500, 1000]), reason };
    } else {
      p.cashier = "admin";
      p.manual = { kind: "amount", cents: rng.pick([20, 25, 30]), reason };
    }
  });

  // ── 6. Anulaciones reales (Consumidor final, días distintos, con horas de margen) ──
  const voidCandidates = plan.filter((p) => p.customer === "CF" && p.ts < nowMs - 3 * 3_600_000);
  const usedDays = new Set<string>();
  let voidN = 0;
  for (const p of rng.shuffle(voidCandidates)) {
    if (voidN >= 3) break;
    const day = guayaquilDay(p.ts);
    if (usedDays.has(day)) continue;
    usedDays.add(day);
    p.voidReason = VOID_REASONS[voidN++];
  }

  // ── 7. Pedidos de hoy en cocina: 2 en preparación y 1 lista (clientes: Consumidor final) ──
  const kitchenAt = [refMs - 18 * MIN_MS, refMs - 9 * MIN_MS, refMs - 4 * MIN_MS];
  const kitchenKinds: Kitchen[] = ["ready", "preparing", "preparing"];
  kitchenAt.forEach((ts, n) => {
    plan.push({
      ts,
      customer: "CF",
      cashier: "cajero",
      lines: buildCart(Math.max(9, localHour(ts)), false),
      method: n === 0 ? "tarjeta" : "efectivo",
      last4: n === 0 ? "4242" : undefined,
      rejectFirst: false,
      kitchen: kitchenKinds[n],
    });
  });

  // ── 8. Ingresos de mercadería al inicio del periodo (el stock del seed no alcanza para 14 días) ──
  const consumption = new Map<string, number>();
  for (const p of plan) {
    for (const [productId, q] of p.lines) {
      for (const r of recipeOf.get(productId) ?? []) {
        consumption.set(r.supplyId, (consumption.get(r.supplyId) ?? 0) + r.qty * q);
      }
    }
  }
  // 3 insumos quedan BAJO el mínimo al final (alerta y reposición): los que menos conteo de merma necesitan
  // (los que se quedan cortos solo con ingresos ajustados no necesitan ninguno). Palitos aparte: acaba en 0.
  const soldOutId = supplyRows.find((s) => s.name === SOLD_OUT_SUPPLY)?.id;
  const reserveLow = (s: { minQty: number }) => Math.floor(s.minQty * 0.6);
  const lowPicks = new Set(
    supplyRows
      .filter((s) => s.id !== soldOutId && s.minQty > 0 && (consumption.get(s.id) ?? 0) > 0)
      .map((s) => ({ s, shrink: Math.max(0, s.stockQty - consumption.get(s.id)! - reserveLow(s)) / s.minQty }))
      .sort((a, b) => a.shrink - b.shrink || a.s.name.localeCompare(b.s.name, "es"))
      .slice(0, 3)
      .map(({ s }) => s.id),
  );
  const stockStart = periodStart + 8 * 3_600_000 + 30 * MIN_MS; // 8:30 del primer día, antes de abrir
  let ingresos = 0;
  for (const s of supplyRows) {
    const used = consumption.get(s.id) ?? 0;
    if (used === 0) continue;
    const reserve = lowPicks.has(s.id) ? reserveLow(s) : Math.ceil(s.minQty * 1.3);
    const missing = used + reserve - s.stockQty;
    if (missing <= 0) continue;
    const step = s.unit === "u" ? 5 : 100;
    await receiveStock(at(stockStart + ingresos * 20_000), {
      supplyId: s.id,
      qty: ceilTo(missing, step),
      note: "Ingreso de mercadería del proveedor",
      userId: admin.id,
    });
    ingresos++;
  }
  log(`Ingresos de mercadería: ${ingresos}`);

  // ── 9. Ventas reales con el servicio de producción ──
  const runTag = nowMs.toString(36);
  let done = 0;
  for (let i = 0; i < plan.length; i++) {
    const p = plan[i];
    const cashierUser = p.cashier === "admin" ? admin : cajero;
    const lines = [...p.lines].map(([productId, qty]) => ({ productId, qty }));
    const base = {
      cashierId: cashierUser.id,
      customerId: customerId.get(p.customer)!,
      lines,
      manualDiscount: p.manual,
      loyaltyRedemption: p.loyaltyProductId ? { productId: p.loyaltyProductId } : undefined,
      idempotencyKey: `demo-${runTag}-${String(i).padStart(4, "0")}`,
    };

    if (p.rejectFirst) {
      const rej = await createSale(at(p.ts - rng.int(30, 90) * 1000), { ...base, payment: { method: "tarjeta", last4: "0000" } });
      if (rej.ok) throw new DemoSalesError("La tarjeta 0000 debía rechazarse.");
    }

    let payment: PaymentInput;
    if (p.method === "efectivo") {
      const t = computeTotals(
        lines.map((l) => {
          const pr = productById.get(l.productId)!;
          return { productId: pr.id, categoryId: pr.categoryId, name: pr.name, unitPriceCents: pr.priceCents, qty: l.qty };
        }),
        promos,
        ivaBps,
        p.ts,
        p.manual,
        p.loyaltyProductId ? { productId: p.loyaltyProductId, capCents: loyaltyCfg.capCents } : null,
      );
      const step = rng.weighted([[1, 25], [100, 30], [500, 25], [1000, 15], [2000, 5]] as const);
      payment = { method: "efectivo", receivedCents: step === 1 ? t.totalCents : Math.max(ceilTo(t.totalCents, step), t.totalCents) };
    } else if (p.method === "tarjeta") {
      payment = { method: "tarjeta", last4: p.last4! };
    } else {
      payment = { method: "transferencia", reference: p.reference!, confirmed: true };
    }

    const res = await createSale(at(p.ts), { ...base, payment });
    if (!res.ok) throw new DemoSalesError(`La venta ${i + 1} no se aprobó: ${res.reason}`);
    const role = p.cashier === "admin" ? ("admin" as const) : ("cajero" as const);
    const actor = { id: cashierUser.id, role };

    if (p.kitchen === "historic") {
      await advanceFulfillment(at(p.ts + rng.int(3, 6) * MIN_MS), { saleId: res.sale.id, to: "lista" }, actor);
      await advanceFulfillment(at(p.ts + rng.int(8, 14) * MIN_MS), { saleId: res.sale.id, to: "entregada" }, actor);
    } else if (p.kitchen === "ready") {
      await advanceFulfillment(at(p.ts + 6 * MIN_MS), { saleId: res.sale.id, to: "lista" }, actor);
    }
    if (p.voidReason) {
      await voidInvoice(at(p.ts + rng.int(16, 40) * MIN_MS), { invoiceId: res.invoice.id, reason: p.voidReason, userId: admin.id });
    }
    done++;
    if (done % 25 === 0) log(`  ${done}/${plan.length} ventas…`);
  }

  // ── 10. Conteo físico de cierre: insumos "bajos" y Palitos agotado (ajustes reales con motivo) ──
  const countAt = Math.min(nowMs, refMs + 60_000);
  const latest = await db.select().from(supplies);
  for (const s of latest) {
    if (s.id === soldOutId && s.stockQty > 0) {
      await adjustStock(at(countAt), {
        supplyId: s.id,
        mode: "absolute",
        value: 0,
        reason: "Conteo físico: se acabaron los palitos",
        userId: admin.id,
      });
      continue;
    }
    if (!lowPicks.has(s.id) || s.stockQty < s.minQty) continue;
    await adjustStock(at(countAt), {
      supplyId: s.id,
      mode: "absolute",
      value: reserveLow(s),
      reason: "Conteo físico de cierre: merma y derrames",
      userId: admin.id,
    });
  }

  return summarize(db, seed, days, ingresos);
}

// ───────────── resumen (solo lectura, SQL independiente del generador) ─────────────
async function rows(db: Db, query: string): Promise<Record<string, unknown>[]> {
  return (await db.all(sql.raw(query))) as Record<string, unknown>[];
}
const n = (v: unknown) => Number(v ?? 0);

export async function summarize(db: Db, seed: number, days: number, receipts: number): Promise<DemoSummary> {
  const [tot] = await rows(
    db,
    `SELECT count(*) AS c, coalesce(sum(total_cents),0) AS t, min(created_at) AS f, max(created_at) AS l,
            sum(CASE WHEN manual_discount_cents > 0 THEN 1 ELSE 0 END) AS md FROM sales WHERE status = 'completada'`,
  );
  const [voided] = await rows(db, `SELECT count(*) AS c FROM sales WHERE status = 'anulada'`);
  const [promoSales] = await rows(
    db,
    `SELECT count(DISTINCT i.sale_id) AS c FROM sale_items i JOIN sales s ON s.id = i.sale_id WHERE s.status = 'completada' AND i.promotion_id IS NOT NULL`,
  );
  const pay = await rows(
    db,
    `SELECT p.method AS m, count(*) AS c, coalesce(sum(p.amount_cents),0) AS t FROM payment_attempts p JOIN sales s ON s.id = p.sale_id
     WHERE s.status = 'completada' AND p.status = 'aprobado' GROUP BY p.method`,
  );
  const byPayment = { efectivo: { count: 0, totalCents: 0 }, tarjeta: { count: 0, totalCents: 0 }, transferencia: { count: 0, totalCents: 0 } };
  for (const r of pay) byPayment[r.m as keyof typeof byPayment] = { count: n(r.c), totalCents: n(r.t) };
  const flavors = await rows(
    db,
    `SELECT p.name AS name, sum(i.qty) AS q FROM sale_items i JOIN sales s ON s.id = i.sale_id JOIN products p ON p.id = i.product_id
     JOIN categories c ON c.id = p.category_id WHERE c.kind = 'sabor' AND s.status = 'completada' GROUP BY p.id ORDER BY q DESC, p.name LIMIT 3`,
  );
  const custs = [];
  for (const c of DEMO_CUSTOMERS) {
    const [row] = await db.select({ id: customers.id }).from(customers).where(eq(customers.docNumber, c.docNumber));
    if (!row) continue;
    const st = await getLoyaltyStatus({ db }, row.id);
    custs.push({ name: c.name, purchases: st.purchases, redeemed: st.redeemed, available: st.available, cycle: st.cycle, every: st.every });
  }
  const [rej] = await rows(db, `SELECT count(*) AS c FROM payment_attempts WHERE status = 'rechazado' AND method = 'tarjeta' AND reference = '0000' AND sale_id IS NULL`);
  const low = await getLowStockSupplies({ db });
  const kitchen = { en_preparacion: 0, lista: 0, entregada: 0 };
  for (const r of await rows(db, `SELECT fulfillment_status AS s, count(*) AS c FROM sales WHERE status = 'completada' GROUP BY fulfillment_status`)) {
    kitchen[r.s as keyof typeof kitchen] = n(r.c);
  }
  const completed = n(tot?.c);
  return {
    seed,
    days,
    sales: {
      completed,
      voided: n(voided?.c),
      totalCents: n(tot?.t),
      avgTicketCents: completed ? Math.round(n(tot?.t) / completed) : 0,
      discountedByManual: n(tot?.md),
      withPromotion: n(promoSales?.c),
    },
    firstSaleAt: n(tot?.f),
    lastSaleAt: n(tot?.l),
    byPayment,
    rejectedCardAttempts: n(rej?.c),
    topFlavors: flavors.map((r) => ({ name: String(r.name), qty: n(r.q) })),
    customers: custs,
    receipts,
    lowSupplies: low.map((s) => ({ name: s.name, stockQty: s.stockQty, minQty: s.minQty, unit: s.unit })),
    kitchen,
  };
}
