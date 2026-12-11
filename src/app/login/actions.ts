"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { authenticate } from "@/lib/auth/login-core";
import { createSession, destroySession } from "@/lib/auth/session";

export interface LoginState {
  error?: string;
  fieldErrors?: { email?: string; password?: string };
  email?: string;
}

const schema = z.object({
  email: z.email("Escribe un correo válido").max(200),
  password: z.string().min(1, "Escribe tu contraseña").max(200),
});

export async function login(_prev: LoginState | undefined, formData: FormData): Promise<LoginState> {
  const parsed = schema.safeParse({
    email: String(formData.get("email") ?? "").trim(),
    password: String(formData.get("password") ?? ""),
  });
  const rawEmail = String(formData.get("email") ?? "");
  if (!parsed.success) {
    const f = z.flattenError(parsed.error).fieldErrors;
    return { email: rawEmail, fieldErrors: { email: f.email?.[0], password: f.password?.[0] } };
  }
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
  const res = await authenticate(db, { ...parsed.data, ip });
  if (!res.ok) {
    await new Promise((r) => setTimeout(r, 400)); // pequeño retraso anti fuerza bruta
    return {
      email: rawEmail,
      error:
        res.reason === "rate_limited"
          ? "Demasiados intentos. Espera unos minutos e inténtalo de nuevo."
          : "Correo o contraseña incorrectos.",
    };
  }
  await createSession(res.user);
  redirect("/panel");
}

export async function logout(): Promise<void> {
  await destroySession();
  redirect("/login");
}
