"use client";

import { useActionState } from "react";
import { FormField, SubmitButton } from "@/components/ui/form-field";
import { Alert } from "@/components/ui/alert";
import { updatePasswordAction } from "../actions";
import type { FormState } from "@/lib/validations/auth";

export function ResetPasswordForm() {
  const [state, action] = useActionState<FormState, FormData>(updatePasswordAction, {});

  return (
    <form action={action} className="space-y-4" noValidate>
      {state.error && <Alert variant="error">{state.error}</Alert>}
      <FormField
        label="Nova senha"
        name="password"
        type="password"
        autoComplete="new-password"
        hint="Mínimo de 8 caracteres, com letras e números."
        error={state.fieldErrors?.password}
        required
      />
      <FormField
        label="Confirmar nova senha"
        name="confirmPassword"
        type="password"
        autoComplete="new-password"
        error={state.fieldErrors?.confirmPassword}
        required
      />
      <SubmitButton className="w-full" size="lg" pendingText="Salvando...">
        Salvar nova senha
      </SubmitButton>
    </form>
  );
}
