"use client";

import { useActionState } from "react";
import { FormField, SubmitButton } from "@/components/ui/form-field";
import { Alert } from "@/components/ui/alert";
import { requestPasswordResetAction } from "../actions";
import type { FormState } from "@/lib/validations/auth";

export function ForgotPasswordForm() {
  const [state, action] = useActionState<FormState, FormData>(requestPasswordResetAction, {});

  return (
    <form action={action} className="space-y-4" noValidate>
      {state.error && <Alert variant="error">{state.error}</Alert>}
      {state.success && <Alert variant="success">{state.success}</Alert>}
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
      <SubmitButton className="w-full" size="lg" pendingText="Enviando...">
        Enviar link de recuperação
      </SubmitButton>
    </form>
  );
}
