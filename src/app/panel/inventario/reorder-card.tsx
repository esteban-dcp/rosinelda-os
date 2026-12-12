"use client";
import { Button } from "@/components/ui/button";
import type { ReorderSuggestion } from "@/lib/services/inventory";
import { formatInt, formatQty } from "./format";

const nf = new Intl.NumberFormat("es-EC", { maximumFractionDigits: 1 });
const dateFmt = new Intl.DateTimeFormat("es-EC", { timeZone: "America/Guayaquil", day: "numeric", month: "long", year: "numeric" });
const linkBtn =
  "press inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-[0.95rem] border border-line-strong bg-surface px-4 font-semibold text-ink hover:border-ink hover:bg-surface-2 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

// Impresión de la lista de compras: al imprimir se marca <html data-print="compras"> y solo queda visible la lista
// (el resto de la página se oculta con display:none, así no sobran hojas en blanco).
const PRINT_CSS = `
.shopping-list { display: none; }
@media print {
  html[data-print="compras"] body *:not(.shopping-list):not(.shopping-list *):not(:has(.shopping-list)) { display: none !important; }
  html[data-print="compras"] :has(> .shopping-list) { border: 0 !important; box-shadow: none !important; padding: 0 !important; margin: 0 !important; background: #fff !important; }
  html[data-print="compras"] .shopping-list { display: block !important; color: #000 !important; background: #fff !important; font-size: 12pt; }
  html[data-print="compras"] .shopping-list * { color: #000 !important; background: transparent !important; box-shadow: none !important; }
}`;

function printShoppingList() {
  const root = document.documentElement;
  root.dataset.print = "compras";
  window.addEventListener("afterprint", () => delete root.dataset.print, { once: true });
  window.print();
}

const REASON: Record<ReorderSuggestion["reason"], string> = {
  cobertura: "Alcanza para pocos días",
  minimo: "En el mínimo",
  ambos: "Pocos días y en el mínimo",
};

/**
 * Tarjeta "Sugerencia de reposición". `onRegister` ausente (solo lectura) oculta el botón de ingreso;
 * "Descargar CSV" solo con `canExport` (admin); "Imprimir lista de compras" lo ve todo el que consulta el inventario.
 */
export function ReorderCard({
  suggestions,
  nowMs,
  canExport = false,
  onRegister,
}: {
  suggestions: ReorderSuggestion[];
  nowMs: number;
  canExport?: boolean;
  onRegister?: (s: ReorderSuggestion) => void;
}) {
  if (suggestions.length === 0) return null;
  const days = suggestions[0].targetDays;
  return (
    <section aria-labelledby="reposicion-titulo" className="mb-5 rounded-lg border border-line-strong bg-surface p-4 shadow-1">
      <h2 id="reposicion-titulo" className="font-display text-lg font-semibold">
        Sugerencia de reposición
      </h2>
      <p className="mb-3 mt-1 text-sm text-muted">
        Cantidad para cubrir {days} {days === 1 ? "día" : "días"} al ritmo de consumo de las últimas 2 semanas, de lo más urgente a lo menos.
      </p>
      <div className="mb-3 flex flex-wrap gap-2">
        <Button variant="secondary" onClick={printShoppingList} icon={<span aria-hidden>🖨</span>}>
          Imprimir lista de compras
        </Button>
        {canExport && (
          <a href="/panel/exportar/compras" download className={linkBtn} aria-label="Descargar CSV de la lista de compras">
            <span aria-hidden>⭳</span> Descargar CSV
          </a>
        )}
      </div>
      <table className="hidden w-full border-collapse text-left @3xl:table">
        <caption className="sr-only">Insumos a reponer con su cobertura y cantidad sugerida</caption>
        <thead>
          <tr className="border-b-2 border-line-strong text-sm text-muted">
            <th scope="col" className="py-2 pr-3">Insumo</th>
            <th scope="col" className="py-2 pr-3 text-right">Stock</th>
            <th scope="col" className="py-2 pr-3 text-right">Cobertura</th>
            <th scope="col" className="py-2 pr-3 text-right">Sugerido</th>
            {onRegister && <th scope="col" className="py-2 text-right"><span className="sr-only">Acción</span></th>}
          </tr>
        </thead>
        <tbody>
          {suggestions.map((s) => (
            <tr key={s.supplyId} className="border-b border-line">
              <th scope="row" className="py-2 pr-3 font-semibold">
                {s.name}
                <span className="block text-sm font-normal text-muted">{REASON[s.reason]}</span>
              </th>
              <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">{formatQty(s.stockQty, s.unit)}</td>
              <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">{nf.format(s.coverageDays)} {s.coverageDays === 1 ? "día" : "días"}</td>
              <td className="whitespace-nowrap py-2 pr-3 text-right font-bold tabular-nums">{formatQty(s.suggestedQty, s.unit)}</td>
              {onRegister && (
                <td className="py-1 text-right">
                  <Button variant="secondary" onClick={() => onRegister(s)} aria-label={`Registrar ingreso de ${s.name}: ${formatQty(s.suggestedQty, s.unit)}`}>
                    Registrar ingreso
                  </Button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="flex flex-col gap-3 @3xl:hidden">
        {suggestions.map((s) => (
          <li key={s.supplyId} className="flex flex-col gap-2 rounded-md border border-line bg-surface-2 p-3">
            <div>
              <h3 className="font-semibold">{s.name}</h3>
              <p className="text-sm text-muted">{REASON[s.reason]}</p>
            </div>
            <dl className="grid grid-cols-3 gap-2 text-sm">
              <div>
                <dt className="text-muted">Stock</dt>
                <dd className="font-semibold tabular-nums">{formatQty(s.stockQty, s.unit)}</dd>
              </div>
              <div>
                <dt className="text-muted">Cobertura</dt>
                <dd className="font-semibold tabular-nums">{nf.format(s.coverageDays)} {s.coverageDays === 1 ? "día" : "días"}</dd>
              </div>
              <div>
                <dt className="text-muted">Sugerido</dt>
                <dd className="font-bold tabular-nums">{formatQty(s.suggestedQty, s.unit)}</dd>
              </div>
            </dl>
            {onRegister && (
              <Button variant="secondary" onClick={() => onRegister(s)} aria-label={`Registrar ingreso de ${s.name}: ${formatQty(s.suggestedQty, s.unit)}`}>
                Registrar ingreso
              </Button>
            )}
          </li>
        ))}
      </ul>
      <div className="shopping-list" aria-hidden>
        <style>{PRINT_CSS}</style>
        <h2 style={{ fontSize: "18pt", fontWeight: 700 }}>Lista de compras</h2>
        <p style={{ marginBottom: "8mm" }}>
          La Rosinelda · {dateFmt.format(nowMs)} · cantidades para {days} {days === 1 ? "día" : "días"}
        </p>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ borderBottom: "2px solid #000", textAlign: "left" }}>
              <th style={{ padding: "2mm 3mm 2mm 0" }}>Insumo</th>
              <th style={{ padding: "2mm 3mm" }}>Unidad</th>
              <th style={{ padding: "2mm 3mm", textAlign: "right" }}>Stock</th>
              <th style={{ padding: "2mm 0 2mm 3mm", textAlign: "right" }}>Sugerido</th>
            </tr>
          </thead>
          <tbody>
            {suggestions.map((s) => (
              <tr key={s.supplyId} style={{ borderBottom: "1px solid #999" }}>
                <td style={{ padding: "2mm 3mm 2mm 0" }}>{s.name}</td>
                <td style={{ padding: "2mm 3mm" }}>{s.unit}</td>
                <td style={{ padding: "2mm 3mm", textAlign: "right" }}>{formatInt(s.stockQty)}</td>
                <td style={{ padding: "2mm 0 2mm 3mm", textAlign: "right", fontWeight: 700 }}>{formatInt(s.suggestedQty)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
