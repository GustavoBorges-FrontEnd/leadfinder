"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminContext, audit, NOT_ALLOWED } from "@/lib/admin";
import { SETTING_KEYS } from "@/lib/settings";

type Result = { ok: true; message?: string } | { ok: false; error: string };

const uuid = z.string().uuid();

// ---------------------------------------------------------------- Usuários

export async function setBlockedAction(userId: string, blocked: boolean, reason: string): Promise<Result> {
  const ctx = await adminContext();
  if (!ctx) return NOT_ALLOWED;
  if (!uuid.safeParse(userId).success) return { ok: false, error: "Usuário inválido." };
  if (userId === ctx.user.id) return { ok: false, error: "Você não pode bloquear a própria conta." };
  const why = reason.trim().slice(0, 300);
  if (blocked && !why) return { ok: false, error: "Informe o motivo do bloqueio." };

  const { error } = await ctx.admin
    .from("users_profiles")
    .update({ is_blocked: blocked, blocked_reason: blocked ? why : null })
    .eq("id", userId);
  if (error) return { ok: false, error: "Não foi possível atualizar o usuário." };

  // Bloqueio também no Supabase Auth: impede novos logins e renovação da sessão.
  const { error: banError } = await ctx.admin.auth.admin.updateUserById(userId, { ban_duration: blocked ? "876000h" : "none" });
  if (banError) console.error("[admin] ban", banError.message);

  await audit(ctx.user.id, blocked ? "admin_block_user" : "admin_unblock_user", { target: userId, reason: why || null });
  revalidatePath("/admin", "layout");
  return { ok: true, message: blocked ? "Conta bloqueada." : "Conta desbloqueada." };
}

export async function setRoleAction(userId: string, role: "user" | "admin"): Promise<Result> {
  const ctx = await adminContext();
  if (!ctx) return NOT_ALLOWED;
  if (!uuid.safeParse(userId).success || !["user", "admin"].includes(role)) return { ok: false, error: "Dados inválidos." };
  if (userId === ctx.user.id && role !== "admin") return { ok: false, error: "Você não pode remover o próprio acesso de administrador." };

  const { error } = await ctx.admin.from("users_profiles").update({ role }).eq("id", userId);
  if (error) return { ok: false, error: "Não foi possível alterar a permissão." };
  await audit(ctx.user.id, role === "admin" ? "admin_grant_admin" : "admin_revoke_admin", { target: userId });
  revalidatePath("/admin", "layout");
  return { ok: true, message: role === "admin" ? "Agora é administrador." : "Acesso de administrador removido." };
}

/**
 * Plano manual (cortesia, parceria, testes). Cria uma assinatura com provider "manual";
 * assinaturas pagas (Stripe) não são alteradas. planId vazio = volta ao plano padrão.
 */
export async function setManualPlanAction(userId: string, planId: string): Promise<Result> {
  const ctx = await adminContext();
  if (!ctx) return NOT_ALLOWED;
  if (!uuid.safeParse(userId).success) return { ok: false, error: "Usuário inválido." };

  const { data: paid } = await ctx.admin
    .from("subscriptions")
    .select("id")
    .eq("user_id", userId)
    .neq("provider", "manual")
    .in("status", ["active", "trialing", "past_due"])
    .limit(1);
  if (paid && paid.length > 0) return { ok: false, error: "Este usuário tem uma assinatura paga ativa. Altere o plano pelo gateway de pagamento." };

  if (planId) {
    const { data: plan } = await ctx.admin.from("plans").select("id").eq("id", planId).single();
    if (!plan) return { ok: false, error: "Plano não encontrado." };
  }

  await ctx.admin
    .from("subscriptions")
    .update({ status: "canceled", current_period_end: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("provider", "manual")
    .in("status", ["active", "trialing"]);

  if (planId) {
    const { error } = await ctx.admin.from("subscriptions").insert({
      user_id: userId,
      plan_id: planId,
      status: "active",
      provider: "manual",
      current_period_start: new Date().toISOString(),
    });
    if (error) return { ok: false, error: "Não foi possível definir o plano." };
  }

  await audit(ctx.user.id, "admin_set_plan", { target: userId, plan: planId || "padrão" });
  revalidatePath("/admin", "layout");
  return { ok: true, message: planId ? "Plano atualizado." : "Usuário voltou ao plano padrão." };
}

// ---------------------------------------------------------------- Planos

const planSchema = z.object({
  name: z.string().trim().min(1).max(60),
  description: z.string().trim().max(300).default(""),
  price_cents: z.number().int().min(0).max(10_000_000).nullable(),
  monthly_search_limit: z.number().int().min(0).max(1_000_000),
  advanced_filters: z.boolean(),
  search_history: z.boolean(),
  full_crm: z.boolean(),
  whatsapp_enabled: z.boolean(),
  advanced_reports: z.boolean(),
  active: z.boolean(),
  stripe_price_id: z.string().trim().max(120).default(""),
});

export async function updatePlanAction(planId: string, input: z.input<typeof planSchema>): Promise<Result> {
  const ctx = await adminContext();
  if (!ctx) return NOT_ALLOWED;
  const parsed = planSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const d = parsed.data;

  const { error } = await ctx.admin
    .from("plans")
    .update({ ...d, description: d.description || null, stripe_price_id: d.stripe_price_id || null })
    .eq("id", planId);
  if (error) return { ok: false, error: "Não foi possível salvar o plano." };
  await audit(ctx.user.id, "admin_update_plan", { plan: planId, changes: d });
  revalidatePath("/admin", "layout");
  return { ok: true, message: `Plano ${d.name} salvo.` };
}

// ---------------------------------------------------------------- Configurações

const settingsSchema = z.object({
  search_provider: z.enum(["osm", "google"]),
  signup_enabled: z.boolean(),
  default_plan_id: z.string().min(1).max(40),
  announcement: z.string().max(500),
  google_free_tier_only: z.boolean(),
  google_text_search_cap: z.number().int().min(0).max(1_000_000),
  google_geocode_cap: z.number().int().min(0).max(1_000_000),
  google_details_basic_cap: z.number().int().min(0).max(1_000_000),
  google_details_contact_cap: z.number().int().min(0).max(1_000_000),
  google_max_pages: z.number().int().min(1).max(3),
});

export async function updateSettingsAction(input: z.input<typeof settingsSchema>): Promise<Result> {
  const ctx = await adminContext();
  if (!ctx) return NOT_ALLOWED;
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };

  const { data: plan } = await ctx.admin.from("plans").select("id").eq("id", parsed.data.default_plan_id).single();
  if (!plan) return { ok: false, error: "Plano padrão não encontrado." };

  const now = new Date().toISOString();
  const rows = SETTING_KEYS.map((key) => ({ key, value: parsed.data[key], updated_at: now, updated_by: ctx.user.id }));
  const { error } = await ctx.admin.from("app_settings").upsert(rows, { onConflict: "key" });
  if (error) return { ok: false, error: "Não foi possível salvar as configurações." };

  await audit(ctx.user.id, "admin_update_settings", { settings: parsed.data });
  revalidatePath("/", "layout");
  return { ok: true, message: "Configurações salvas." };
}
