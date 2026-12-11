import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { LeadSearch } from "@/components/leads/lead-search";
import { requireUser } from "@/lib/auth";
import { getMonthlySearchCount, getUserPlan, type Plan } from "@/lib/plans";
import { freeQuotaStatus, maxPagesPerSearch } from "@/lib/google-quota";
import { Progress } from "@/components/ui/controls";
import { Card, CardContent } from "@/components/ui/card";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Encontrar Leads" };

export default async function FindLeadsPage() {
  const { user, supabase, profile } = await requireUser();

  const { search_provider: provider } = await getSettings();
  const isAdmin = profile?.role === "admin";
  const placesReady = provider === "osm" || Boolean(process.env.GOOGLE_PLACES_API_KEY);
  const serviceReady = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
  const mapsKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY ?? "";

  let plan: Plan | null = null;
  let used = 0;
  let planError: string | null = null;
  if (serviceReady) {
    try {
      [plan, used] = await Promise.all([getUserPlan(user.id), getMonthlySearchCount(user.id)]);
    } catch (err) {
      planError = err instanceof Error ? err.message : "Erro ao carregar o plano.";
    }
  }

  // Números marcados como "não contatar" — o registro mais recente de cada número vale.
  const { data: consents } = await supabase
    .from("consent_records")
    .select("phone, status, recorded_at")
    .eq("channel", "whatsapp")
    .not("phone", "is", null)
    .order("recorded_at", { ascending: true });
  const latest = new Map<string, string>();
  for (const c of consents ?? []) latest.set(c.phone as string, c.status as string);
  const optedOut = [...latest].filter(([, s]) => s !== "granted").map(([p]) => p);

  const ready = placesReady && serviceReady && plan;

  const { data: savedLeads } = await supabase.from("leads").select("place_id").not("place_id", "is", null).limit(5000);

  const { data: templates } = await supabase
    .from("message_templates")
    .select("id, name, body")
    .order("updated_at", { ascending: false });

  // Consumo da faixa gratuita do Google — visível só para o administrador da plataforma.
  const quota = ready && isAdmin && provider === "google" ? await freeQuotaStatus().catch(() => null) : null;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        title="Encontrar Leads"
        description="Pesquise empresas por segmento e região e entre em contato pelo WhatsApp."
      />

      {!placesReady && isAdmin && (
        <Alert variant="warning" title="Google Places não configurado">
          Para pesquisar empresas, adicione <code className="rounded bg-muted px-1">GOOGLE_PLACES_API_KEY</code> ao{" "}
          <code className="rounded bg-muted px-1">.env.local</code> e reinicie o servidor. O passo a passo está no README,
          seção “Google Places”.
        </Alert>
      )}
      {!serviceReady && (
        <Alert variant="warning" title="Service role do Supabase não configurada">
          A busca precisa de <code className="rounded bg-muted px-1">SUPABASE_SERVICE_ROLE_KEY</code> no servidor para
          controlar os limites do plano.
        </Alert>
      )}
      {planError && <Alert variant="error" title="Plano não encontrado">{planError}</Alert>}

      {quota && (
        <Card>
          <CardContent className="grid gap-4 p-4 sm:grid-cols-2 xl:grid-cols-[auto_1fr_1fr_1fr_1fr] xl:items-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Cota gratuita do Google · {quota.enabled ? "trava ligada" : "trava DESLIGADA"}
            </p>
            {[
              { label: "Páginas de busca", ...quota.textSearch },
              { label: "Buscas por raio", ...quota.geocode },
              { label: "Meus Leads: nomes", ...quota.detailsBasic },
              { label: "Meus Leads: telefones", ...quota.detailsContact },
            ].map((q) => (
              <div key={q.label} className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span>{q.label}</span>
                  <span className="tabular-nums text-muted-foreground">
                    {q.used} / {q.cap} no mês
                  </span>
                </div>
                <Progress value={(q.used / q.cap) * 100} />
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {!placesReady && !isAdmin && (
        <Alert variant="info">A busca de empresas está temporariamente indisponível. Tente novamente mais tarde.</Alert>
      )}

      {ready ? (
        <LeadSearch
          maxPages={provider === "osm" ? 1 : await maxPagesPerSearch()}
          provider={provider}
          templates={(templates ?? []) as { id: string; name: string; body: string }[]}
          savedPlaceIds={(savedLeads ?? []).map((l) => l.place_id as string)}
          waMode={profile?.whatsapp_open_mode ?? "app"}
          plan={{ name: plan!.name, limit: plan!.monthly_search_limit, advancedFilters: plan!.advanced_filters }}
          initialUsed={used}
          optedOutPhones={optedOut}
          mapsKey={mapsKey}
        />
      ) : null}
    </div>
  );
}
