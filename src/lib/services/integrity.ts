/**
 * Verificación de integridad de la BD (SOLO LECTURA): recalcula con SQL independiente las
 * invariantes que el POS, el inventario y la facturación deben cumplir y reporta cada violación.
 * Se usa desde `pnpm db:verify` y se prueba contra BD temporales sanas y corrompidas a propósito.
 */
import { sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";

export const SAMPLE_LIMIT = 5;

export type IntegrityCheck = {
  id: string;
  title: string;
  /** Filas revisadas por la regla (p. ej. insumos, ventas, facturas). */
  checked: number;
  violations: number;
  /** Hasta SAMPLE_LIMIT descripciones de violaciones. */
  samples: string[];
  ok: boolean;
};

export type IntegrityReport = { ok: boolean; checks: IntegrityCheck[] };

type Rule = {
  id: string;
  title: string;
  /** SELECT count(*) de lo que revisa la regla. */
  subject: string;
  /** SELECT con una sola columna `detail` por violación. */
  violations: string;
};

const id8 = (col: string) => `substr(${col}, 1, 8)`;

const RULES: Rule[] = [
  {
    id: "stock-ledger",
    title: "Stock de cada insumo = suma de stock_movements",
    subject: "SELECT count(*) FROM supplies",
    violations: `SELECT 'insumo "' || name || '": stock ' || stock || ' ≠ ledger ' || ledger AS detail FROM (
      SELECT s.name AS name, s.stock_qty AS stock,
             COALESCE((SELECT SUM(m.qty) FROM stock_movements m WHERE m.supply_id = s.id), 0) AS ledger
      FROM supplies s) WHERE stock <> ledger`,
  },
  {
    id: "stock-nonneg",
    title: "Stock nunca negativo",
    subject: "SELECT count(*) FROM supplies",
    violations: `SELECT 'insumo "' || s.name || '": stock ' || s.stock_qty FROM supplies s WHERE s.stock_qty < 0
      UNION ALL
      SELECT 'insumo "' || s.name || '": ledger ' || SUM(m.qty) FROM supplies s
        JOIN stock_movements m ON m.supply_id = s.id GROUP BY s.id HAVING SUM(m.qty) < 0`,
  },
  {
    id: "sale-totals",
    title: "Venta completada: total = subtotal − descuento + IVA",
    subject: "SELECT count(*) FROM sales WHERE status = 'completada'",
    violations: `SELECT 'venta ' || ${id8("id")} || ': total ' || total_cents || ' ≠ ' || subtotal_cents || ' − ' || discount_cents || ' + ' || tax_cents
      FROM sales WHERE status = 'completada' AND total_cents <> subtotal_cents - discount_cents + tax_cents`,
  },
  {
    id: "sale-items",
    title: "Venta completada: suma de ítems = subtotal − descuento (y subtotal = Σ precio × cantidad)",
    subject: "SELECT count(*) FROM sales WHERE status = 'completada'",
    violations: `SELECT 'venta ' || ${id8("id")} || ': ítems ' || lines || ' ≠ base ' || (subtotal_cents - discount_cents) || ' o subtotal ' || subtotal_cents || ' ≠ bruto ' || gross FROM (
      SELECT s.id AS id, s.subtotal_cents AS subtotal_cents, s.discount_cents AS discount_cents,
             COALESCE((SELECT SUM(i.line_total_cents) FROM sale_items i WHERE i.sale_id = s.id), 0) AS lines,
             COALESCE((SELECT SUM(i.unit_price_cents * i.qty) FROM sale_items i WHERE i.sale_id = s.id), 0) AS gross
      FROM sales s WHERE s.status = 'completada')
      WHERE lines <> subtotal_cents - discount_cents OR gross <> subtotal_cents`,
  },
  {
    id: "sale-discounts",
    title: "Venta completada: descuentos de ítems = descuento de la venta",
    subject: "SELECT count(*) FROM sales WHERE status = 'completada'",
    violations: `SELECT 'venta ' || ${id8("id")} || ': ítems ' || items_discount || ' ≠ venta ' || discount_cents FROM (
      SELECT s.id AS id, s.discount_cents AS discount_cents,
             COALESCE((SELECT SUM(i.discount_cents) FROM sale_items i WHERE i.sale_id = s.id), 0) AS items_discount
      FROM sales s WHERE s.status = 'completada') WHERE items_discount <> discount_cents`,
  },
  {
    id: "invoice-sequence",
    title: "Facturas: números únicos, secuencia 1..N sin huecos y contador al día",
    subject: "SELECT count(*) FROM invoices",
    violations: `SELECT 'factura n.º ' || number || ' en la posición ' || rn || ' (hueco o desorden)' FROM (
        SELECT number, ROW_NUMBER() OVER (ORDER BY number) AS rn FROM invoices) WHERE number <> rn
      UNION ALL SELECT 'número repetido: ' || number FROM invoices GROUP BY number HAVING COUNT(*) > 1
      UNION ALL SELECT 'etiqueta repetida: ' || number_label FROM invoices GROUP BY number_label HAVING COUNT(*) > 1
      UNION ALL SELECT 'etiqueta ' || number_label || ' no corresponde al n.º ' || number FROM invoices
        WHERE substr(number_label, -9) <> printf('%09d', number)
      UNION ALL SELECT 'contador invoice = ' || c.value || ' ≠ última factura ' || COALESCE((SELECT MAX(number) FROM invoices), 0)
        FROM counters c WHERE c.name = 'invoice' AND c.value <> COALESCE((SELECT MAX(number) FROM invoices), 0)
      UNION ALL SELECT 'falta el contador invoice' WHERE EXISTS (SELECT 1 FROM invoices)
        AND NOT EXISTS (SELECT 1 FROM counters WHERE name = 'invoice')`,
  },
  {
    id: "void-restock",
    title: "Ventas anuladas: reposición opuesta al consumo; completadas sin reposición; estado coherente con la factura",
    subject: "SELECT count(*) FROM sales",
    violations: `SELECT 'venta anulada ' || ${id8("sale_id")} || ': consumo ' || v || ' y reposición ' || a || ' no se anulan' FROM (
        SELECT s.id AS sale_id, m.supply_id,
               SUM(CASE m.type WHEN 'venta' THEN m.qty ELSE 0 END) AS v,
               SUM(CASE m.type WHEN 'anulacion' THEN m.qty ELSE 0 END) AS a
        FROM sales s JOIN stock_movements m ON m.ref_type = 'sale' AND m.ref_id = s.id AND m.type IN ('venta', 'anulacion')
        WHERE s.status = 'anulada' GROUP BY s.id, m.supply_id) WHERE v + a <> 0
      UNION ALL SELECT 'venta completada ' || ${id8("s.id")} || ' tiene movimientos de anulación'
        FROM sales s WHERE s.status = 'completada'
        AND EXISTS (SELECT 1 FROM stock_movements m WHERE m.ref_type = 'sale' AND m.ref_id = s.id AND m.type = 'anulacion')
      UNION ALL SELECT 'venta ' || ${id8("s.id")} || ' (' || s.status || ') con factura ' || i.status
        FROM sales s JOIN invoices i ON i.sale_id = s.id
        WHERE (s.status = 'completada' AND i.status <> 'emitida') OR (s.status = 'anulada' AND i.status <> 'anulada')`,
  },
  {
    id: "payments",
    title: "Pagos: exactamente 1 aprobado por venta y total pagado ≥ total",
    subject: "SELECT count(*) FROM sales",
    violations: `SELECT 'venta ' || ${id8("s.id")} || ': ' || COUNT(p.id) || ' pagos aprobados, pagado ' || COALESCE(SUM(p.amount_cents), 0) || ' vs total ' || s.total_cents
        FROM sales s LEFT JOIN payment_attempts p ON p.sale_id = s.id AND p.status = 'aprobado'
        GROUP BY s.id HAVING COUNT(p.id) <> 1 OR COALESCE(SUM(p.amount_cents), 0) < s.total_cents
      UNION ALL SELECT 'pago aprobado ' || ${id8("id")} || ' sin venta' FROM payment_attempts
        WHERE status = 'aprobado' AND sale_id IS NULL`,
  },
  {
    id: "sale-invoice",
    title: "Ninguna venta sin factura ni factura sin venta",
    subject: "SELECT (SELECT count(*) FROM sales) + (SELECT count(*) FROM invoices)",
    violations: `SELECT 'venta ' || ${id8("s.id")} || ' sin factura' FROM sales s
        WHERE NOT EXISTS (SELECT 1 FROM invoices i WHERE i.sale_id = s.id)
      UNION ALL SELECT 'factura n.º ' || i.number || ' sin venta' FROM invoices i
        WHERE NOT EXISTS (SELECT 1 FROM sales s WHERE s.id = i.sale_id)`,
  },
  {
    id: "loyalty-redemptions",
    title: "Canjes de fidelidad: venta del mismo cliente, descuento ≤ tope y ≤ el de su línea, sin más canjes activos que premios ganados",
    subject: "SELECT count(*) FROM loyalty_redemptions",
    // Tope y N vigentes (ausente = defecto 450 / 10). Si se cambian tras canjear, (b) y (c) pueden avisar: es informativo.
    violations: `SELECT 'canje ' || ${id8("r.id")} || ': su venta no existe o es de otro cliente' FROM loyalty_redemptions r
        WHERE NOT EXISTS (SELECT 1 FROM sales s WHERE s.id = r.sale_id AND s.customer_id = r.customer_id)
      UNION ALL SELECT 'canje ' || ${id8("r.id")} || ': descuento ' || r.discount_cents || ' > tope ' || cap || ', o mayor que el de su línea (' || COALESCE(i.discount_cents, 'sin línea') || ')'
        FROM (SELECT COALESCE((SELECT CAST(value AS INTEGER) FROM settings WHERE key = 'loyalty_reward_cap_cents'), 450) AS cap) c, loyalty_redemptions r
        LEFT JOIN sale_items i ON i.sale_id = r.sale_id AND i.product_id = r.product_id
        WHERE i.id IS NULL OR r.discount_cents > i.discount_cents OR r.discount_cents > c.cap
      UNION ALL SELECT 'cliente ' || ${id8("customer_id")} || ': ' || active || ' canjes activos, solo ' || ((total - 1) / every) || ' premios posibles' FROM (
          SELECT r.customer_id AS customer_id, COUNT(*) AS active,
                 (SELECT COUNT(*) FROM sales a WHERE a.customer_id = r.customer_id) AS total,
                 COALESCE((SELECT CAST(value AS INTEGER) FROM settings WHERE key = 'loyalty_every'), 10) AS every
          FROM loyalty_redemptions r JOIN sales s ON s.id = r.sale_id WHERE s.status = 'completada' GROUP BY r.customer_id)
        WHERE active > ((total - 1) / every)`,
  },
];

async function scalar(db: Db, query: string): Promise<number> {
  const rows = (await db.all(sql.raw(query))) as Record<string, unknown>[];
  return Number(Object.values(rows[0] ?? {})[0] ?? 0);
}

/** Ejecuta todas las reglas contra `db` (solo SELECT). */
export async function runIntegrityChecks(deps: { db: Db }): Promise<IntegrityReport> {
  const { db } = deps;
  const checks: IntegrityCheck[] = [];
  for (const rule of RULES) {
    const [checked, violations, samples] = await Promise.all([
      scalar(db, rule.subject),
      scalar(db, `SELECT count(*) FROM (${rule.violations})`),
      db.all(sql.raw(`SELECT * FROM (${rule.violations}) LIMIT ${SAMPLE_LIMIT}`)),
    ]);
    checks.push({
      id: rule.id,
      title: rule.title,
      checked,
      violations,
      samples: (samples as Record<string, unknown>[]).map((r) => String(Object.values(r)[0])),
      ok: violations === 0,
    });
  }
  return { ok: checks.every((c) => c.ok), checks };
}

/** Informe de texto: ✔/✘ por regla, conteos y muestras de las violaciones. */
export function formatIntegrityReport(report: IntegrityReport): string {
  const lines: string[] = [];
  for (const c of report.checks) {
    lines.push(`${c.ok ? "✔" : "✘"} ${c.title} — ${c.checked} revisados, ${c.violations} violaciones`);
    for (const s of c.samples) lines.push(`    · ${s}`);
    if (c.violations > c.samples.length) lines.push(`    · … y ${c.violations - c.samples.length} más`);
  }
  const bad = report.checks.filter((c) => !c.ok).length;
  lines.push("", report.ok ? `Integridad OK (${report.checks.length} reglas).` : `FALLA: ${bad} de ${report.checks.length} reglas incumplidas.`);
  return lines.join("\n");
}
