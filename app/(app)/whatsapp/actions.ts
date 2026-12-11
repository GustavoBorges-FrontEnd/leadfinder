"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { normalizeBrPhone } from "@/lib/leads/shared";

type Result = { ok: true; message?: string } | { ok: false; error: string };
const uuid = z.string().uuid();

async function ctx() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

function refresh() {
  revalidatePath("/whatsapp");
  revalidatePath("/meus-leads");
  revalidatePath("/dashboard");
}

/** Número do WhatsApp do próprio usuário (para testes) e como abrir as conversas. */
export async function saveWhatsappSettingsAction(number: string, mode: string): Promise<Result> {
  const { supabase, user } = await ctx();
  if (!user) return { ok: false, error: "Sessão expirada." };
  if (mode !== "app" && mode !== "web") return { ok: false, error: "Modo inválido." };
  const phone = number.trim() ? normalizeBrPhone(number) : null;
  if (number.trim() && !phone) return { ok: false, error: "Número inválido. Use DDD + número, ex.: (21) 98930-2715." };

  const { error } = await supabase.from("users_profiles").update({ whatsapp_number: phone, whatsapp_open_mode: mode }).eq("id", user.id);
  if (error) return { ok: false, error: "Não foi possível salvar." };
  revalidatePath("/", "layout");
  return { ok: true, message: "Configurações do WhatsApp salvas." };
}

/**
 * O cliente respondeu (no WhatsApp normal a plataforma não recebe as mensagens; o usuário registra).
 * Grava uma resposta e avança o status do lead para "Respondeu" se ele ainda estava antes disso no funil.
 */
export async function registerReplyAction(leadId: string): Promise<Result> {
  if (!uuid.safeParse(leadId).success) return { ok: false, error: "Lead inválido." };
  const { supabase, user } = await ctx();
  if (!user) return { ok: false, error: "Sessão expirada." };

  const { data: lead } = await supabase.from("leads").select("id, status, search_id").eq("id", leadId).single();
  if (!lead) return { ok: false, error: "Lead não encontrado." };

  const { error } = await supabase.from("message_history").insert({
    user_id: user.id,
    lead_id: leadId,
    search_id: lead.search_id,
    direction: "inbound",
    channel: "manual",
    status: "received",
  });
  if (error) return { ok: false, error: "Não foi possível registrar a resposta." };

  if (["novo", "pendente", "contatado"].includes(lead.status)) {
    await supabase.from("leads").update({ status: "respondeu" }).eq("id", leadId);
  }
  refresh();
  return { ok: true, message: "Resposta registrada." };
}

export async function undoHistoryAction(messageId: string): Promise<Result> {
  if (!uuid.safeParse(messageId).success) return { ok: false, error: "Registro inválido." };
  const { supabase, user } = await ctx();
  if (!user) return { ok: false, error: "Sessão expirada." };
  const { error } = await supabase.from("message_history").delete().eq("id", messageId).eq("channel", "manual");
  if (error) return { ok: false, error: "Não foi possível desfazer." };
  refresh();
  return { ok: true, message: "Registro removido." };
}
