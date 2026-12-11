"use client";

import { useActionState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { DEMO_ACCOUNTS } from "@/lib/auth/demo-hint";
import { login, type LoginState } from "./actions";

export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState | undefined, FormData>(login, undefined);
  const emailRef = useRef<HTMLInputElement>(null);
  const passRef = useRef<HTMLInputElement>(null);

  // Rellena los campos no controlados con las credenciales demo.
  function fill(email: string, password: string) {
    if (emailRef.current) emailRef.current.value = email;
    if (passRef.current) passRef.current.value = password;
    passRef.current?.focus();
  }

  return (
    <form action={action} noValidate className="flex flex-col gap-4">
      {state?.error && (
        <div role="alert" className="rounded-md bg-error-bg px-4 py-3 text-base font-semibold text-error">
          {state.error}
        </div>
      )}
      <Field
        ref={emailRef}
        label="Correo"
        name="email"
        type="email"
        autoComplete="username"
        required
        defaultValue={state?.email}
        error={state?.fieldErrors?.email}
      />
      <Field
        ref={passRef}
        label="Contraseña"
        name="password"
        type="password"
        autoComplete="current-password"
        required
        error={state?.fieldErrors?.password}
      />
      <Button type="submit" size="lg" loading={pending} className="w-full">
        {pending ? "Ingresando…" : "Ingresar"}
      </Button>

      {/* SOLO DEMO para el jurado: ver src/lib/auth/demo-hint.ts */}
      <details className="rounded-md border border-line p-3 text-sm text-muted">
        <summary className="min-h-11 cursor-pointer content-center font-semibold">Demo para el jurado</summary>
        <div className="mt-2 flex flex-wrap gap-2">
          {DEMO_ACCOUNTS.map((a) => (
            <Button key={a.email} variant="secondary" onClick={() => fill(a.email, a.password)}>
              Usar {a.label}
            </Button>
          ))}
        </div>
      </details>
    </form>
  );
}
