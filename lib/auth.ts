import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { UserProfile } from "@/types";

/**
 * Retorna o usuário autenticado e seu perfil. Redireciona para o login se não houver sessão
 * e encerra a sessão de contas bloqueadas. Memoizado por requisição.
 */
export const requireUser = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("users_profiles")
    .select("id, email, full_name, company_name, phone, avatar_url, role, is_blocked, created_at, whatsapp_number, whatsapp_open_mode")
    .eq("id", user.id)
    .single<UserProfile>();

  if (profile?.is_blocked) {
    await supabase.auth.signOut();
    redirect("/login?erro=bloqueado");
  }

  return { user, profile, supabase };
});

/** Para rotas do painel administrativo (Etapa 8). A checagem real também está no RLS via is_admin(). */
export async function requireAdmin() {
  const ctx = await requireUser();
  if (ctx.profile?.role !== "admin") redirect("/dashboard");
  return ctx;
}
