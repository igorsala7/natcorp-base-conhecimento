"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { signIn, type AuthState } from "../actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" className="h-[50px] w-full rounded-xl text-base" disabled={pending}>
      {pending ? "Entrando…" : "Entrar"}
    </Button>
  );
}

export default function LoginPage() {
  const [state, formAction] = useActionState<AuthState, FormData>(
    signIn,
    undefined,
  );

  return (
    // Sem cartão: no login do APEX o formulário fica direto sobre o branco,
    // e a moldura é a tela dividida (ver o layout).
    <div>
      <h1 className="text-3xl font-bold tracking-[-0.02em] text-text">Entrar</h1>
      <p className="mt-2 text-base font-medium text-text-muted">Entre com seu e-mail e senha para continuar.</p>

      <form action={formAction} className="mt-8 space-y-5">
        <Field label="E-mail" htmlFor="email" required>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            placeholder="voce@natcorp.com.br"
            className="h-12 rounded-xl px-3.5"
          />
        </Field>

        {/* O erro fica no último campo: é onde o foco está quando falha. */}
        <Field label="Senha" htmlFor="password" required error={state?.error ?? null}>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            className="h-12 rounded-xl px-3.5"
          />
        </Field>

        <div className="pt-1">
          <SubmitButton />
        </div>
      </form>
    </div>
  );
}
