"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { createCategoryAction, renameCategoryAction } from "./actions";
import type { CategoryOption } from "./types";

const KINDS = [
  ["sabor", "Sabores"],
  ["cono", "Conos"],
  ["copa", "Copas"],
  ["topping", "Toppings"],
  ["bebida", "Bebidas"],
  ["otro", "Otro"],
] as const;

export function CategoriesDialog({
  open,
  categories,
  onClose,
  onDone,
}: {
  open: boolean;
  categories: CategoryOption[];
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  return (
    <Dialog open={open} onClose={onClose} title="Categorías" description="Cree categorías nuevas o cambie el nombre de las existentes.">
      {open && <CategoriesForm categories={categories} onDone={onDone} onClose={onClose} />}
    </Dialog>
  );
}

function CategoriesForm({ categories, onDone, onClose }: { categories: CategoryOption[]; onDone: (m: string) => void; onClose: () => void }) {
  const [names, setNames] = useState<Record<string, string>>({});
  const [newName, setNewName] = useState("");
  const [kind, setKind] = useState<string>("otro");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const run = (fn: () => ReturnType<typeof createCategoryAction>, after?: () => void) => {
    if (pending) return;
    setError(null);
    start(async () => {
      const r = await fn();
      if (r.ok) {
        after?.();
        onDone(r.message);
      } else setError(r.message);
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col gap-2">
        {categories.map((c) => {
          const value = names[c.id] ?? c.name;
          const changed = value.trim() !== c.name;
          return (
            <li key={c.id} className="flex items-end gap-2">
              <Field
                label={`Nombre de la categoría ${c.name}`}
                hideLabel
                value={value}
                maxLength={40}
                containerClassName="flex-1"
                onChange={(e) => setNames((s) => ({ ...s, [c.id]: e.target.value }))}
              />
              <Button
                variant="secondary"
                disabled={!changed || pending}
                onClick={() => run(() => renameCategoryAction(c.id, value))}
              >
                Renombrar
              </Button>
            </li>
          );
        })}
      </ul>
      <form
        className="flex flex-col gap-3 border-t border-line pt-4"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => createCategoryAction({ name: newName, kind }), () => setNewName(""));
        }}
      >
        <h3 className="font-display text-lg font-semibold">Nueva categoría</h3>
        <Field label="Nombre" value={newName} maxLength={40} onChange={(e) => setNewName(e.target.value)} autoComplete="off" />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="cat-kind" className="text-sm font-semibold">
            Tipo
          </label>
          <select
            id="cat-kind"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
            className="min-h-11 w-full rounded-md border border-line-strong bg-surface px-3 text-base text-ink focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus"
          >
            {KINDS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" loading={pending} disabled={newName.trim().length < 2}>
          Crear categoría
        </Button>
      </form>
      {error && (
        <p role="alert" className="rounded-md bg-error-bg p-3 text-base font-semibold text-error">
          {error}
        </p>
      )}
      <div className="flex justify-end">
        <Button variant="secondary" onClick={onClose}>
          Cerrar
        </Button>
      </div>
    </div>
  );
}
