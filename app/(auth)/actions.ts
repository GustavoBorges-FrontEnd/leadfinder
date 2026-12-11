"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import { logActivity } from "@/lib/activity";
import { getSettings } from "@/lib/settings";
import { translateAuthError } from "@/lib/auth-errors";
import { safeNextPath } from "@/lib/utils";
import {
  emailOnlySchema,
  newPasswordSchema,
  signInSchema,
  signUpSchema,
  type FormState,
} from "@/lib/validations/auth";

function str(formData: FormData, key: string) {
  const v = formData.get(key);
  return typeof v === "string" ? v : "";
}

// ---------------------------------------------------------------- Login
export async function signInAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { email: str(formData, "email") };
  const parsed = signInSchema.safeParse({ email: values.email, password: str(formData, "password") });
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors, values };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) {
    const code = error.code === "email_not_confirmed" ? "email_not_confirmed" : undefined;
    return { error: translateAuthError(error), code, values };
  }

  // Contas bloqueadas pelo administrador não podem entrar.
  const { data: profile } = await supabase
    .from("users_profiles")
    .select("is_blocked")
    .eq("id", data.user.id)
    .single();

  if (profile?.is_blocked) {
    await supabase.auth.signOut();
    await logActivity(data.user.id, "auth_blocked_login_attempt");
    return { error: "Esta conta está bloqueada. Entre em contato com o suporte.", values };
  }

  await logActivity(data.user.id, "auth_sign_in");
  redirect(safeNextPath(str(formData, "next")));
}

// ---------------------------------------------------------------- Cadastro
export async function signUpAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { fullName: str(formData, "fullName"), email: str(formData, "email") };
  const parsed = signUpSchema.safeParse({
    ...values,
    password: str(formData, "password"),
    confirmPassword: str(formData, "confirmPassword"),
    terms: str(formData, "terms"),
  });
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors, values };

  if (!(await getSettings()).signup_enabled) {
    return { error: "Novos cadastros estão fechados no momento. Tente novamente mais tarde.", values };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      emailRedirectTo: `${publicEnv.siteUrl}/auth/confirm?next=/dashboard`,
      data: { full_name: parsed.data.fullName, terms_accepted: "true" },
    },
  });

  if (error) return { error: translateAuthError(error), values };

  // Com "Confirm email" ativo, o Supabase devolve um usuário sem identidades quando o e-mail já existe
  // (para não revelar contas). Mostramos a mesma tela para não vazar essa informação.
  await logActivity(data.user?.id ?? null, "auth_sign_up");

  if (data.session) redirect("/dashboard"); // confirmação de e-mail desativada no projeto
  redirect(`/verificar-email?email=${encodeURIComponent(parsed.data.email)}`);
}

// ---------------------------------------------------------------- Reenviar verificação
export async function resendVerificationAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = emailOnlySchema.safeParse({ email: str(formData, "email") });
  if (!parsed.success) return { error: "E-mail inválido." };

  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: parsed.data.email,
    options: { emailRedirectTo: `${publicEnv.siteUrl}/auth/confirm?next=/dashboard` },
  });

  if (error) return { error: translateAuthError(error) };
  return { success: "Enviamos um novo link de confirmação. Confira também a caixa de spam." };
}

// ---------------------------------------------------------------- Recuperação de senha
export async function requestPasswordResetAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { email: str(formData, "email") };
  const parsed = emailOnlySchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors, values };

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${publicEnv.siteUrl}/auth/confirm?next=/redefinir-senha`,
  });

  // Só exibimos erro de limite de envio; os demais retornam a mesma mensagem para não revelar quais e-mails existem.
  if (error && (error.code === "over_email_send_rate_limit" || error.status === 429)) {
    return { error: translateAuthError(error), values };
  }
  await logActivity(null, "auth_password_reset_requested");
  return {
    success: "Se houver uma conta com este e-mail, você receberá um link para redefinir a senha em instantes.",
    values,
  };
}

// ---------------------------------------------------------------- Definir nova senha (após o link)
export async function updatePasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = newPasswordSchema.safeParse({
    password: str(formData, "password"),
    confirmPassword: str(formData, "confirmPassword"),
  });
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "O link de redefinição expirou ou é inválido. Solicite um novo." };

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: translateAuthError(error) };

  await logActivity(user.id, "auth_password_reset_completed");
  redirect("/dashboard?senha=redefinida");
}

// ---------------------------------------------------------------- Logout
export async function signOutAction() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  await supabase.auth.signOut();
  if (user) await logActivity(user.id, "auth_sign_out");
  redirect("/login");
}
