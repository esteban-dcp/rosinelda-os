"use client";
import { Button } from "@/components/ui/button";
import type { ReorderSuggestion } from "@/lib/services/inventory";
import { formatQty } from "./format";

const nf = new Intl.NumberFormat("es-EC", { maximumFractionDigits: 1 });
const REASON: Record<ReorderSuggestion["reason"], string> = {
  cobertura: "Alcanza para pocos días",
  minimo: "En el mínimo",
  ambos: "Pocos días y en el mínimo",
};

/** Tarjeta "Sugerencia de reposición". `onRegister` ausente (solo lectura) oculta el botón. */
export function ReorderCard({ suggestions, onRegister }: { suggestions: ReorderSuggestion[]; onRegister?: (s: ReorderSuggestion) => void }) {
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
    </section>
  );
}
