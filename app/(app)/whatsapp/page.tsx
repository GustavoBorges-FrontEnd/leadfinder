import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { WhatsappSettings } from "@/components/whatsapp/whatsapp-settings";
import { WhatsappHistory, type HistoryItem } from "@/components/whatsapp/whatsapp-history";
import { requireUser } from "@/lib/auth";
import { numberFormat, percentFormat } from "@/lib/utils";

export const metadata: Metadata = { title: "WhatsApp" };

export default async function WhatsappPage() {
  const { supabase, profile } = await requireUser();

  const [templatesRes, historyRes, outCount, inCount] = await Promise.all([
    supabase.from("message_templates").select("id, name, body").order("updated_at", { ascending: false }),
    supabase
      .from("message_history")
      .select("id, lead_id, search_id, template_id, direction, created_at")
      .eq("channel", "manual")
      .order("created_at", { ascending: false })
      .limit(60),
    supabase.from("message_history").select("id", { count: "exact", head: true }).eq("direction", "outbound"),
    supabase.from("message_history").select("id", { count: "exact", head: true }).eq("direction", "inbound"),
  ]);

  const history = historyRes.data ?? [];
  const leadIds = [...new Set(history.map((h) => h.lead_id).filter(Boolean) as string[])];
  const searchIds = [...new Set(history.map((h) => h.search_id).filter(Boolean) as string[])];
  type LeadInfo = { id: string; label: string | null; contact_name: string | null; segment: string | null; city: string | null; status: string };
  type SearchInfo = { id: string; segment: string; city: string | null };
  const leadRows: LeadInfo[] = leadIds.length
    ? (((await supabase.from("leads").select("id, label, contact_name, segment, city, status").in("id", leadIds)).data ?? []) as LeadInfo[])
    : [];
  const searchRows: SearchInfo[] = searchIds.length
    ? (((await supabase.from("searches").select("id, segment, city").in("id", searchIds)).data ?? []) as SearchInfo[])
    : [];
  const leads = new Map<string, LeadInfo>(leadRows.map((l): [string, LeadInfo] => [l.id, l]));
  const searches = new Map<string, SearchInfo>(searchRows.map((x): [string, SearchInfo] => [x.id, x]));
  const templates = (templatesRes.data ?? []) as { id: string; name: string; body: string }[];
  const templateName = new Map<string, string>(templates.map((t): [string, string] => [t.id, t.name]));

  // Último registro de resposta por lead — para saber se ainda dá para "registrar resposta".
  const lastInbound = new Map<string, string>();
  for (const h of history) if (h.direction === "inbound" && h.lead_id && !lastInbound.has(h.lead_id)) lastInbound.set(h.lead_id, h.created_at);

  const items: HistoryItem[] = history.map((h) => {
    const lead = h.lead_id ? leads.get(h.lead_id) : undefined;
    const search = h.search_id ? searches.get(h.search_id) : undefined;
    const title = lead?.label || lead?.contact_name || (lead ? [lead.segment, lead.city].filter(Boolean).join(" · ") : null) || (search ? [search.segment, search.city].filter(Boolean).join(" · ") : "Contato avulso");
    const replied = h.lead_id ? (lastInbound.get(h.lead_id) ?? "") > h.created_at : false;
    return {
      id: h.id,
      direction: h.direction as "inbound" | "outbound",
      at: h.created_at,
      leadId: h.lead_id,
      title,
      subtitle: lead ? "Lead salvo" : "Direto da busca (não salvo)",
      template: h.template_id ? templateName.get(h.template_id) ?? null : null,
      canRegisterReply: h.direction === "outbound" && Boolean(h.lead_id) && !replied,
    };
  });

  const sent = outCount.count ?? 0;
  const replies = inCount.count ?? 0;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="WhatsApp"
        description="Contato pelo seu WhatsApp: a plataforma abre a conversa com a mensagem pronta e você revisa e envia."
      />

      <section className="grid gap-4 sm:grid-cols-3">
        {[
          { label: "Conversas abertas", value: numberFormat.format(sent) },
          { label: "Respostas registradas", value: numberFormat.format(replies) },
          { label: "Taxa de resposta", value: percentFormat.format(sent ? replies / sent : 0) },
        ].map((k) => (
          <Card key={k.label}>
            <CardContent className="space-y-1 p-5">
              <p className="text-sm font-medium text-muted-foreground">{k.label}</p>
              <p className="font-display text-3xl font-bold tabular-nums">{k.value}</p>
            </CardContent>
          </Card>
        ))}
      </section>

      <WhatsappSettings
        number={profile?.whatsapp_number ?? ""}
        mode={profile?.whatsapp_open_mode ?? "app"}
        templates={templates}
      />

      <WhatsappHistory items={items} />
    </div>
  );
}
