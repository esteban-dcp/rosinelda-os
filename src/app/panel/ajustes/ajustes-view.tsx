"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import type { SettingKey, SettingsForm } from "@/lib/services/settings";
import { saveSettingsAction } from "./actions";

type Errors = Partial<Record<string, string>>;
type Status = { kind: "ok" | "error"; message: string } | null;

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-line bg-surface p-4 shadow-1 sm:p-6">
      <h2 className="font-display text-lg font-semibold">{title}</h2>
      {description && <p className="mb-4 mt-1 text-sm text-muted">{description}</p>}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

const notice = "rounded-md border border-line-strong bg-surface-2 p-3 text-sm text-ink sm:col-span-2";

export function AjustesView({ initial }: { initial: SettingsForm }) {
  const router = useRouter();
  const [saved, setSaved] = useState<SettingsForm>(initial);
  const [values, setValues] = useState<SettingsForm>(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [status, setStatus] = useState<Status>(null);
  const [pending, start] = useTransition();

  const dirty = (Object.keys(values) as SettingKey[]).some((k) => values[k] !== saved[k]);

  function props(key: SettingKey) {
    return {
      id: `ajuste-${key}`,
      name: key,
      value: values[key],
      error: errors[key],
      disabled: pending,
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
        setValues((v) => ({ ...v, [key]: e.target.value }));
        setStatus(null);
        if (errors[key]) setErrors((er) => ({ ...er, [key]: undefined }));
      },
    };
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    setStatus(null);
    start(async () => {
      try {
        const r = await saveSettingsAction(values);
        if (r.ok) {
          setSaved(r.values);
          setValues(r.values);
          setErrors({});
          setStatus({ kind: "ok", message: r.message });
          router.refresh();
          return;
        }
        if (r.kind === "validacion") {
          setErrors(r.fieldErrors);
          const first = Object.keys(r.fieldErrors)[0];
          if (first) setTimeout(() => document.getElementById(`ajuste-${first}`)?.focus(), 0);
          setStatus({ kind: "error", message: first ? "Revisa los campos marcados en rojo." : r.message });
          return;
        }
        setStatus({ kind: "error", message: r.message });
        if (r.kind === "no_autorizado") router.refresh();
      } catch {
        setStatus({ kind: "error", message: "No se pudo guardar. Revisa tu conexión e inténtalo de nuevo." });
      }
    });
  }

  return (
    <>
      <h1 className="mb-1 text-2xl font-bold">Ajustes</h1>
      <p className="mb-4 text-sm text-muted">Datos del negocio, impuestos, facturación y pagos simulados. Solo el administrador puede editarlos.</p>
      <form onSubmit={submit} noValidate className="flex max-w-4xl flex-col gap-5" aria-label="Ajustes del negocio">
        <Section title="Negocio y contacto" description="Se muestran en el sitio público y en las facturas.">
          <Field label="Nombre comercial" hint="Aparece en el sitio y el panel." autoComplete="off" maxLength={80} {...props("business_name")} />
          <Field label="Año de fundación" hint="Entre 1900 y el año actual." inputMode="numeric" maxLength={4} {...props("since")} />
          <Field label="Dirección" containerClassName="sm:col-span-2" autoComplete="off" maxLength={200} {...props("address")} />
          <Field label="Teléfono" hint="Ej. (06) 264-0108" type="tel" maxLength={30} {...props("phone")} />
          <Field label="Correo electrónico" type="email" autoComplete="off" maxLength={120} {...props("email")} />
          <Field label="Instagram" hint="Solo el usuario, sin @ ni enlace. Ej. rosinelda_ec" autoCapitalize="none" maxLength={30} {...props("instagram")} />
          <Field label="Facebook" hint="Solo el usuario o página, sin @ ni enlace." autoCapitalize="none" maxLength={50} {...props("facebook")} />
          <Field label="Horario" hint="Texto corto, máximo 60 caracteres. Ej. L–D 9:00–19:00" containerClassName="sm:col-span-2" maxLength={60} {...props("hours")} />
        </Section>

        <Section title="Impuestos">
          <Field label="IVA (%)" hint="Tarifa vigente en Ecuador: 15 %. Admite hasta 2 decimales (0 a 30)." inputMode="decimal" maxLength={5} {...props("iva_bps")} />
          <p role="note" className={notice}>
            <strong>El cambio solo afecta a las ventas nuevas.</strong> Las ventas y facturas ya emitidas conservan el IVA con el que se hicieron.
          </p>
        </Section>

        <Section title="Ventas" description="Reglas del punto de venta.">
          <Field
            label="Descuento máximo del cajero (%)"
            hint="Tope del descuento manual que puede aplicar un cajero (0 a 100, hasta 2 decimales; 0 lo desactiva). El administrador no tiene tope."
            inputMode="decimal"
            maxLength={6}
            {...props("discount_max_bps")}
          />
          <p role="note" className={notice}>
            Se valida en el servidor al cobrar. Aplica a descuentos en % y en monto (equivalente al % del subtotal tras promociones).
          </p>
        </Section>

        <Section title="Fidelidad" description="Programa de puntos: cada N compras de un cliente identificado, un helado gratis.">
          <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-line-strong p-3 font-semibold has-focus-visible:outline-3 has-focus-visible:outline-focus sm:col-span-2">
            <input
              id="ajuste-loyalty_enabled"
              name="loyalty_enabled"
              type="checkbox"
              role="switch"
              checked={values.loyalty_enabled === "1"}
              disabled={pending}
              onChange={(e) => {
                setValues((v) => ({ ...v, loyalty_enabled: e.target.checked ? "1" : "0" }));
                setStatus(null);
              }}
              className="size-6 accent-primary"
            />
            Programa de puntos activado
          </label>
          <Field
            label="Compras por helado gratis"
            hint="Entero de 2 a 50. Ejemplo: 10 = cada 10 compras, un helado gratis."
            inputMode="numeric"
            maxLength={2}
            {...props("loyalty_every")}
          />
          <Field
            label="Tope del premio (USD)"
            hint="Lo máximo que se regala por helado, con hasta 2 decimales. Ej. 4,50. Se descuenta el menor entre el precio de una unidad y este tope."
            inputMode="decimal"
            maxLength={7}
            {...props("loyalty_reward_cap_cents")}
          />
          <p role="note" className={notice}>
            Solo acumulan los clientes identificados (el Consumidor final no). Las compras se cuentan de las ventas completadas: al anular una venta se ajusta solo.
            <strong> Cambiar las compras por premio recalcula los premios disponibles de todos los clientes</strong>; los canjes ya hechos se conservan. Desactivar el programa oculta el progreso y el canje en caja, pero el conteo sigue.
          </p>
        </Section>

        <Section title="Inventario" description="Sugerencia de reposición de insumos.">
          <Field
            label="Días de cobertura a reponer"
            hint="Entero de 1 a 60. La sugerencia calcula cuánto comprar para cubrir estos días al ritmo de consumo de las últimas 2 semanas."
            inputMode="numeric"
            maxLength={2}
            {...props("reorder_cover_days")}
          />
          <p role="note" className={notice}>
            Se usa en el tablero de Inventario y en el aviso del Resumen. No cambia el stock ni las ventas.
          </p>
        </Section>

        <Section title="Facturación" description="Datos del emisor que se imprimen en cada factura.">
          <p role="note" className={notice}>
            <strong>Datos de demostración: RUC ficticio, sin validez tributaria.</strong>
          </p>
          <Field label="Razón social" containerClassName="sm:col-span-2" maxLength={120} {...props("business_legal_name")} />
          <Field label="RUC" hint="13 dígitos (ficticio)." inputMode="numeric" maxLength={13} {...props("business_ruc")} />
          <div className="hidden sm:block" aria-hidden />
          <Field label="Establecimiento" hint="3 dígitos. Ej. 001" inputMode="numeric" maxLength={3} {...props("invoice_establishment")} />
          <Field label="Punto de emisión" hint="3 dígitos. Ej. 001" inputMode="numeric" maxLength={3} {...props("invoice_point")} />
        </Section>

        <Section title="Pagos simulados" description="No se procesan pagos reales: la tarjeta es una simulación para la demostración.">
          <Field
            label="Tarjetas rechazadas (últimos 4 dígitos)"
            hint="Lista separada por comas, sin repetir. Una tarjeta que termine en alguno de estos números será rechazada. Ej. 0000, 1111"
            containerClassName="sm:col-span-2"
            {...props("card_reject_last4")}
          />
        </Section>

        <div className="sticky bottom-0 -mx-1 flex flex-wrap items-center gap-3 border-t border-line bg-surface px-1 py-3">
          <Button type="submit" loading={pending} disabled={!dirty}>
            {pending ? "Guardando…" : "Guardar cambios"}
          </Button>
          {dirty && !pending && (
            <Button variant="ghost" onClick={() => { setValues(saved); setErrors({}); setStatus(null); }}>
              Descartar cambios
            </Button>
          )}
          {dirty && !pending && (
            <span className="text-sm font-semibold text-ink">
              <span aria-hidden>● </span>Hay cambios sin guardar
            </span>
          )}
          <div aria-live="polite" role="status" className="min-w-0 text-sm font-semibold">
            {status && (
              <span className={status.kind === "ok" ? "text-success" : "text-error"}>{status.message}</span>
            )}
          </div>
        </div>
      </form>
    </>
  );
}
