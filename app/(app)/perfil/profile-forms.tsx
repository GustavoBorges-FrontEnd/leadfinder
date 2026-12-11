"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { FormField, SubmitButton } from "@/components/ui/form-field";
import { Alert } from "@/components/ui/alert";
import { changePasswordAction, deleteAccountAction, updateProfileAction } from "./actions";
import { Button } from "@/components/ui/button";
import type { FormState } from "@/lib/validations/auth";

/** Dispara toast quando a action retorna sucesso. */
function useSuccessToast(state: FormState, onSuccess?: () => void) {
  const last = useRef<FormState | null>(null);
  useEffect(() => {
    if (state !== last.current && state.success) {
      toast.success(state.success);
      onSuccess?.();
    }
    last.current = state;
  }, [state, onSuccess]);
}

export function ProfileForm({
  email,
  initial,
}: {
  email: string;
  initial: { fullName: string; companyName: string; phone: string };
}) {
  const [state, action] = useActionState<FormState, FormData>(updateProfileAction, {});
  useSuccessToast(state);
  const v = state.values ?? initial;

  return (
    <form action={action} className="space-y-4" noValidate>
      {state.error && <Alert variant="error">{state.error}</Alert>}
      <FormField label="Nome completo" name="fullName" autoComplete="name" defaultValue={v.fullName} error={state.fieldErrors?.fullName} required />
      <FormField label="E-mail" name="email-display" type="email" value={email} readOnly disabled hint="O e-mail de acesso não pode ser alterado por aqui." />
      <FormField label="Empresa" name="companyName" autoComplete="organization" placeholder="Opcional" defaultValue={v.companyName} error={state.fieldErrors?.companyName} />
      <FormField label="Telefone" name="phone" type="tel" autoComplete="tel" placeholder="(21) 99999-9999" defaultValue={v.phone} error={state.fieldErrors?.phone} />
      <SubmitButton pendingText="Salvando...">Salvar alterações</SubmitButton>
    </form>
  );
}

export function ChangePasswordForm() {
  const [state, action] = useActionState<FormState, FormData>(changePasswordAction, {});
  const formRef = useRef<HTMLFormElement>(null);
  useSuccessToast(state, () => formRef.current?.reset());

  return (
    <form ref={formRef} action={action} className="space-y-4" noValidate>
      {state.error && <Alert variant="error">{state.error}</Alert>}
      <FormField label="Senha atual" name="currentPassword" type="password" autoComplete="current-password" error={state.fieldErrors?.currentPassword} required />
      <FormField
        label="Nova senha"
        name="password"
        type="password"
        autoComplete="new-password"
        hint="Mínimo de 8 caracteres, com letras e números."
        error={state.fieldErrors?.password}
        required
      />
      <FormField label="Confirmar nova senha" name="confirmPassword" type="password" autoComplete="new-password" error={state.fieldErrors?.confirmPassword} required />
      <SubmitButton pendingText="Alterando...">Alterar senha</SubmitButton>
    </form>
  );
}

export function DeleteAccountForm() {
  const [state, action] = useActionState<FormState, FormData>(deleteAccountAction, {});
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <Button variant="outline" className="border-destructive/40 text-destructive hover:bg-destructive/5 hover:text-destructive" onClick={() => setOpen(true)}>
        Excluir minha conta
      </Button>
    );
  }

  return (
    <form action={action} className="space-y-4 rounded-lg border border-destructive/30 bg-destructive/5 p-4" noValidate>
      <p className="text-sm">
        Isso apaga <strong>definitivamente</strong> sua conta, pesquisas, leads, observações, modelos e histórico. Não dá para desfazer. Se quiser
        guardar uma cópia, baixe seus dados antes.
      </p>
      {state.error && <Alert variant="error">{state.error}</Alert>}
      <FormField label="Sua senha" name="password" type="password" autoComplete="current-password" error={state.fieldErrors?.password} required />
      <FormField label="Digite EXCLUIR para confirmar" name="confirm" autoComplete="off" error={state.fieldErrors?.confirm} required />
      <div className="flex gap-2">
        <SubmitButton variant="destructive" pendingText="Excluindo...">
          Excluir definitivamente
        </SubmitButton>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
