import "server-only";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Registra uma atividade em usage_logs (auditoria / painel admin).
 * Usa a service role porque o usuário não tem permissão de escrita nessa tabela.
 * Nunca derruba o fluxo principal: se falhar ou não estiver configurado, apenas registra no console.
 */
export async function logActivity(userId: string | null, action: string, metadata: Record<string, unknown> = {}) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return;
  try {
    const h = await headers();
    const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
    const admin = createAdminClient();
    await admin.from("usage_logs").insert({
      user_id: userId,
      action,
      metadata: { ...metadata, ip, user_agent: h.get("user-agent") },
    });
  } catch (err) {
    console.error("[activity] falha ao registrar", action, err);
  }
}
