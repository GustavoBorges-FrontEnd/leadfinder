"use client";

import Link from "next/link";
import { useActionState } from "react";
import { FormField, SubmitButton } from "@/components/ui/form-field";
import { Alert } from "@/components/ui/alert";
import { signInAction } from "../actions";
import type { FormState } from "@/lib/validations/auth";

export function LoginForm({ next }: { next?: string }) {
  const [state, action] = useActionState<FormState, FormData>(signInAction, {});

  return (
    <form action={action} className="space-y-4" noValidate>
      <input type="hidden" name="next" value={next ?? ""} />

      {state.error && (
        <Alert variant="error">
          {state.error}
          {state.code === "email_not_confirmed" && state.values?.email && (
            <>
              {" "}
              <Link
                href={`/verificar-email?email=${encodeURIComponent(state.values.email)}`}
                className="font-semibold underline"
              >
                Reenviar confirmação
              </Link>
            </>
          )}
        </Alert>
      )}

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
        autoComplete="current-password"
        error={state.fieldErrors?.password}
        required
        action={
          <Link href="/recuperar-senha" className="text-xs font-medium text-primary hover:underline">
            Esqueci minha senha
          </Link>
        }
      />
      <SubmitButton className="w-full" size="lg" pendingText="Entrando...">
        Entrar
      </SubmitButton>
    </form>
  );
}
