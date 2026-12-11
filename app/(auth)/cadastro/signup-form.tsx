"use client";

import Link from "next/link";
import { useActionState } from "react";
import { FormField, SubmitButton } from "@/components/ui/form-field";
import { Alert } from "@/components/ui/alert";
import { signUpAction } from "../actions";
import type { FormState } from "@/lib/validations/auth";

export function SignUpForm() {
  const [state, action] = useActionState<FormState, FormData>(signUpAction, {});
  const termsError = state.fieldErrors?.terms?.[0];

  return (
    <form action={action} className="space-y-4" noValidate>
      {state.error && <Alert variant="error">{state.error}</Alert>}

      <FormField
        label="Nome completo"
        name="fullName"
        autoComplete="name"
        placeholder="Seu nome"
        defaultValue={state.values?.fullName}
        error={state.fieldErrors?.fullName}
        required
      />
      <FormField
        label="E-mail"
        name="email"
        type="email"
        autoComplete="email"
        placeholder="voce@empresa.com.br"
        defaultValue={state.values?.email}
        error={state.fieldErrors?.email}
        required
      />
      <FormField
        label="Senha"
        name="password"
        type="password"
        autoComplete="new-password"
        hint="Mínimo de 8 caracteres, com letras e números."
        error={state.fieldErrors?.password}
        required
      />
      <FormField
        label="Confirmar senha"
        name="confirmPassword"
        type="password"
        autoComplete="new-password"
        error={state.fieldErrors?.confirmPassword}
        required
      />

      <div className="space-y-1.5">
        <label className="flex items-start gap-2.5 text-sm text-muted-foreground">
          <input
            type="checkbox"
            name="terms"
            className="mt-0.5 size-4 rounded border-input accent-[hsl(var(--primary))]"
            aria-invalid={termsError ? true : undefined}
          />
          <span>
            Li e aceito os{" "}
            <Link href="/termos" target="_blank" className="font-medium text-primary hover:underline">Termos de Uso</Link> e a{" "}
            <Link href="/privacidade" target="_blank" className="font-medium text-primary hover:underline">Política de Privacidade</Link>, e estou
            ciente de que os contatos que eu fizer devem respeitar a LGPD.
          </span>
        </label>
        {termsError && <p className="text-xs font-medium text-destructive">{termsError}</p>}
      </div>

      <SubmitButton className="w-full" size="lg" pendingText="Criando conta...">
        Criar conta
      </SubmitButton>
    </form>
  );
}
