"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/activity";
import { translateAuthError } from "@/lib/auth-errors";
import { changePasswordSchema, profileSchema, type FormState } from "@/lib/validations/auth";

function str(formData: FormData, key: string) {
  const v = formData.get(key);
  return typeof v === "string" ? v : "";
}

export async function updateProfileAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = {
    fullName: str(formData, "fullName"),
    companyName: str(formData, "companyName"),
    phone: str(formData, "phone"),
  };
  const parsed = profileSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors, values };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Sua sessão expirou. Entre novamente." };

  // O RLS + os grants de coluna garantem que só estes campos do próprio perfil podem ser alterados.
  const { error } = await supabase
    .from("users_profiles")
    .update({
      full_name: parsed.data.fullName,
      company_name: parsed.data.companyName || null,
      phone: parsed.data.phone || null,
    })
    .eq("id", user.id);

  if (error) return { error: "Não foi possível salvar o perfil. Tente novamente.", values };

  await logActivity(user.id, "profile_updated");
  revalidatePath("/", "layout");
  return { success: "Perfil atualizado.", values };
}

export async function changePasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = changePasswordSchema.safeParse({
    currentPassword: str(formData, "currentPassword"),
    password: str(formData, "password"),
    confirmPassword: str(formData, "confirmPassword"),
  });
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return { error: "Sua sessão expirou. Entre novamente." };

  // O Supabase não exige a senha atual para trocar a senha; validamos aqui para evitar
  // que alguém com acesso a uma sessão aberta troque a senha sem conhecê-la.
  const { error: verifyError } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: parsed.data.currentPassword,
  });
  if (verifyError) {
    await logActivity(user.id, "password_change_failed_verification");
    return { fieldErrors: { currentPassword: ["Senha atual incorreta."] } };
  }

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: translateAuthError(error) };

  await logActivity(user.id, "password_changed");
  return { success: "Senha alterada com sucesso." };
}

/**
 * LGPD art. 18, VI: exclusão da conta e de todos os dados do usuário.
 * Confirma a senha, impede que o último administrador se apague e remove o usuário do Supabase Auth —
 * as tabelas ligadas a ele são apagadas em cascata (registros de uso ficam sem vínculo com a pessoa).
 */
export async function deleteAccountAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const password = str(formData, "password");
  const confirm = str(formData, "confirm").trim().toUpperCase();
  if (confirm !== "EXCLUIR") return { fieldErrors: { confirm: ["Digite EXCLUIR para confirmar."] } };
  if (!password) return { fieldErrors: { password: ["Informe sua senha."] } };
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return { error: "Exclusão indisponível: SUPABASE_SERVICE_ROLE_KEY não configurada." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return { error: "Sua sessão expirou. Entre novamente." };

  const { error: verifyError } = await supabase.auth.signInWithPassword({ email: user.email, password });
  if (verifyError) return { fieldErrors: { password: ["Senha incorreta."] } };

  const admin = createAdminClient();
  const { data: me } = await admin.from("users_profiles").select("role").eq("id", user.id).single();
  if (me?.role === "admin") {
    const { count } = await admin.from("users_profiles").select("id", { count: "exact", head: true }).eq("role", "admin");
    if ((count ?? 0) <= 1) return { error: "Você é o único administrador. Torne outra pessoa administradora antes de excluir sua conta." };
  }

  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) {
    console.error("[deleteAccount]", error.message);
    return { error: "Não foi possível excluir a conta. Tente novamente ou fale com o suporte." };
  }

  // Registro sem nenhum dado pessoal (nem IP), só para contar que houve uma exclusão.
  await admin.from("usage_logs").insert({ user_id: null, action: "account_deleted", metadata: {} });
  await supabase.auth.signOut();
  redirect("/login?conta=excluida");
}
