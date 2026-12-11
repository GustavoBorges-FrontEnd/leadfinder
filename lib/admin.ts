import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { logActivity } from "@/lib/activity";
import { requireAdmin } from "@/lib/auth";

/**
 * Contexto de administrador para Server Actions e rotas.
 * Confirma no banco (não confia no navegador) que o usuário logado é admin e não está bloqueado.
 * Retorna null em qualquer outro caso — a action deve responder com erro.
 */
export async function adminContext() {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const admin = createAdminClient();
  const { data: profile } = await admin.from("users_profiles").select("role, is_blocked, email").eq("id", user.id).single();
  if (!profile || profile.role !== "admin" || profile.is_blocked) return null;
  return { user, admin, email: profile.email as string };
}

/** Registro de auditoria das ações administrativas (aparece em Administração › Uso das APIs). */
export function audit(adminId: string, action: `admin_${string}`, metadata: Record<string, unknown>) {
  return logActivity(adminId, action, metadata);
}

export const NOT_ALLOWED = { ok: false as const, error: "Acesso restrito a administradores." };

/**
 * Para as páginas do painel: confirma que é admin (redireciona se não for) e devolve o cliente
 * com service role. Retorna null se a service role não estiver configurada.
 */
export async function adminPageClient() {
  const ctx = await requireAdmin();
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  return { admin: createAdminClient(), userId: ctx.user.id };
}
