import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Ingresar · La Rosinelda" };

export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-4 py-10">
      <header className="text-center">
        <p className="text-sm font-semibold uppercase tracking-wide text-muted">La Rosinelda</p>
        <h1 className="text-3xl font-bold">Ingresar al panel</h1>
      </header>
      <section className="rounded-lg border border-line bg-surface p-5 shadow-2">
        <LoginForm />
      </section>
    </main>
  );
}
