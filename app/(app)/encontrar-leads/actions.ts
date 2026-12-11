"use server";

import { createClient } from "@/lib/supabase/server";
import { digitsOnly } from "@/lib/leads/shared";

/**
 * LGPD: registra que um contato pediu para não ser mais procurado.
 * Guardamos só o número (e a origem do pedido) — é o registro mínimo necessário para
 * respeitar o descadastramento. Nenhum outro dado do Google é armazenado.
 */
export async function markDoNotContactAction(phoneIntl: string): Promise<{ ok: boolean; error?: string }> {
  const phone = digitsOnly(phoneIntl);
  if (phone.length < 10 || phone.length > 15) return { ok: false, error: "Telefone inválido." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sessão expirada." };

  const { error } = await supabase.from("consent_records").insert({
    user_id: user.id,
    phone,
    channel: "whatsapp",
    legal_basis: "legitimo_interesse",
    status: "opted_out",
    source: "pedido_do_contato_registrado_pelo_usuario",
  });
  if (error) return { ok: false, error: "Não foi possível registrar. Tente novamente." };
  return { ok: true };
}

/**
 * Registra que o usuário abriu uma conversa no WhatsApp a partir de uma pesquisa.
 * Sem telefone e sem texto (dados do Google não são guardados): só data, pesquisa e modelo.
 * Alimenta os gráficos de contatos e os relatórios.
 */
export async function logContactAction(searchId: string | null, templateId: string | null): Promise<{ ok: boolean }> {
  const uuid = /^[0-9a-f-]{36}$/i;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false };

  const { error } = await supabase.from("message_history").insert({
    user_id: user.id,
    direction: "outbound",
    channel: "manual",
    status: "opened_manual",
    search_id: searchId && uuid.test(searchId) ? searchId : null,
    template_id: templateId && uuid.test(templateId) ? templateId : null,
  });
  return { ok: !error };
}

export async function undoDoNotContactAction(phoneIntl: string): Promise<{ ok: boolean; error?: string }> {
  const phone = digitsOnly(phoneIntl);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sessão expirada." };

  // Histórico imutável: desfazer é um novo registro, não uma exclusão.
  const { error } = await supabase.from("consent_records").insert({
    user_id: user.id,
    phone,
    channel: "whatsapp",
    legal_basis: "legitimo_interesse",
    status: "granted",
    source: "correcao_registrada_pelo_usuario",
  });
  if (error) return { ok: false, error: "Não foi possível desfazer." };
  return { ok: true };
}
