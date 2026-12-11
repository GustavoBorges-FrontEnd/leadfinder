import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/settings";

export type Plan = {
  id: string;
  name: string;
  monthly_search_limit: number;
  advanced_filters: boolean;
  search_history: boolean;
  full_crm: boolean;
  whatsapp_enabled: boolean;
  advanced_reports: boolean;
};

/**
 * Plano vigente do usuário. Enquanto as assinaturas (Etapa 7) não existem, quem não tem
 * assinatura ativa usa o plano padrão definido em Administração › Configurações
 * (sem valor lá: DEFAULT_PLAN_ID do .env; por fim 'basico').
 */
export async function getUserPlan(userId: string): Promise<Plan> {
  const admin = createAdminClient();
  const { data: sub } = await admin
    .from("subscriptions")
    .select("plan_id")
    .eq("user_id", userId)
    .in("status", ["active", "trialing"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const planId = sub?.plan_id ?? (await getSettings()).default_plan_id;
  const { data: plan, error } = await admin
    .from("plans")
    .select("id, name, monthly_search_limit, advanced_filters, search_history, full_crm, whatsapp_enabled, advanced_reports")
    .eq("id", planId)
    .single<Plan>();

  if (error || !plan) throw new Error(`Plano "${planId}" não encontrado na tabela plans.`);
  return plan;
}

function startOfMonth() {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString();
}

/** Pesquisas feitas no mês corrente — contadas no backend, nunca confiando no navegador. */
export async function getMonthlySearchCount(userId: string): Promise<number> {
  const admin = createAdminClient();
  const { count } = await admin
    .from("searches")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .neq("status", "failed")
    .gte("created_at", startOfMonth());
  return count ?? 0;
}

/** Limite simples por usuário: no máximo `max` chamadas à API do Google em `windowSeconds`. */
export async function isRateLimited(userId: string, max = 15, windowSeconds = 60): Promise<boolean> {
  const admin = createAdminClient();
  const since = new Date(Date.now() - windowSeconds * 1000).toISOString();
  const { count } = await admin
    .from("usage_logs")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .or("action.like.places_%,action.like.osm_%")
    .gte("created_at", since);
  return (count ?? 0) >= max;
}
