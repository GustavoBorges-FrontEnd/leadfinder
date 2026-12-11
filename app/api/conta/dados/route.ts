import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/lib/activity";

export const dynamic = "force-dynamic";

/**
 * LGPD art. 18 (acesso e portabilidade): baixa, em JSON, todos os dados do usuário logado.
 * Usa o cliente do próprio usuário, então o RLS garante que só saem os dados dele.
 */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sessão expirada." }, { status: 401 });

  const own = (table: string, column = "user_id") => supabase.from(table).select("*").eq(column, user.id).limit(50_000);

  const [profile, subscriptions, searches, leads, notes, statusHistory, templates, messages, consents, usage] = await Promise.all([
    supabase
      .from("users_profiles")
      .select("id, email, full_name, company_name, phone, whatsapp_number, whatsapp_open_mode, role, terms_accepted_at, created_at, updated_at")
      .eq("id", user.id)
      .single(),
    own("subscriptions"),
    own("searches"),
    own("leads"),
    own("lead_notes"),
    own("lead_status_history"),
    own("message_templates"),
    own("message_history"),
    own("consent_records"),
    own("usage_logs"),
  ]);

  const payload = {
    gerado_em: new Date().toISOString(),
    observacao:
      "Cópia dos seus dados no LeadFinder (LGPD, art. 18). Dados de estabelecimentos do Google Maps não são armazenados pela plataforma e por isso não aparecem aqui; os leads trazem o identificador do Google (place_id).",
    conta: { id: user.id, email: user.email, criada_em: user.created_at, ultimo_login: user.last_sign_in_at },
    perfil: profile.data,
    assinaturas: subscriptions.data ?? [],
    pesquisas: searches.data ?? [],
    leads: leads.data ?? [],
    observacoes: notes.data ?? [],
    historico_de_status: statusHistory.data ?? [],
    modelos_de_mensagem: templates.data ?? [],
    contatos_e_respostas: messages.data ?? [],
    registros_de_consentimento: consents.data ?? [],
    registros_de_uso: usage.data ?? [],
  };

  await logActivity(user.id, "data_export");
  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="leadfinder-meus-dados-${stamp}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
