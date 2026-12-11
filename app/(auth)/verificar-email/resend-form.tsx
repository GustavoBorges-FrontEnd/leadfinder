"use client";

import { useActionState } from "react";
import { FormField, SubmitButton } from "@/components/ui/form-field";
import { Alert } from "@/components/ui/alert";
import { resendVerificationAction } from "../actions";
import type { FormState } from "@/lib/validations/auth";

export function ResendForm({ defaultEmail }: { defaultEmail: string }) {
  const [state, action] = useActionState<FormState, FormData>(resendVerificationAction, {});

  return (
    <form action={action} className="space-y-3">
      {state.error && <Alert variant="error">{state.error}</Alert>}
      {state.success && <Alert variant="success">{state.success}</Alert>}
      {defaultEmail ? (
        <input type="hidden" name="email" value={defaultEmail} />
      ) : (
        <FormField label="E-mail" name="email" type="email" autoComplete="email" required />
      )}
      <SubmitButton variant="outline" className="w-full" pendingText="Reenviando...">
        Reenviar e-mail de confirmação
      </SubmitButton>
    </form>
  );
}
