import type { Metadata } from "next";
import Link from "next/link";
import { Radar } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { LeadsTable } from "@/components/my-leads/leads-table";
import { requireUser } from "@/lib/auth";
import { getUserPlan } from "@/lib/plans";
import { parseFilters, type LeadRow } from "@/lib/leads/crm";
import { leadsQuery } from "@/lib/leads/query";

export const metadata: Metadata = { title: "Meus Leads" };

const PAGE_SIZE = 15; // cada página consulta o Google para exibir nome e endereço: páginas menores poupam a cota

export default async function MyLeadsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const filters = parseFilters(sp);
  const page = Math.max(1, Number(sp.pagina) || 1);
  const { user, supabase, profile } = await requireUser();

  const from = (page - 1) * PAGE_SIZE;
  const [leadsRes, optionsRes, countsRes, templatesRes, consentsRes, plan] = await Promise.all([
    leadsQuery(supabase, filters, { count: true }).range(from, from + PAGE_SIZE - 1),
    supabase.from("leads").select("segment, city").limit(5000),
    supabase.rpc("lead_status_counts"),
    supabase.from("message_templates").select("id, name, body").order("updated_at", { ascending: false }),
    supabase.from("consent_records").select("phone, status").eq("channel", "whatsapp").not("phone", "is", null).order("recorded_at", { ascending: true }),
    process.env.SUPABASE_SERVICE_ROLE_KEY ? getUserPlan(user.id).catch(() => null) : Promise.resolve(null),
  ]);

  const rows = (leadsRes.data ?? []) as LeadRow[];
  const total = leadsRes.count ?? 0;
  const segments = [...new Set((optionsRes.data ?? []).map((o) => o.segment).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const cities = [...new Set((optionsRes.data ?? []).map((o) => o.city).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const counts = (countsRes.data ?? {}) as Record<string, number>;
  const hasAny = Object.values(counts).some((n) => n > 0);

  const latest = new Map<string, string>();
  for (const c of consentsRes.data ?? []) latest.set(c.phone as string, c.status as string);
  const optedOut = [...latest].filter(([, s]) => s !== "granted").map(([p]) => p);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader title="Meus Leads" description="Empresas que você salvou, com status, contatos e observações." />

      {leadsRes.error && <Alert variant="error">Não foi possível carregar os leads. Verifique se a migration 3 foi aplicada.</Alert>}

      {!hasAny && !leadsRes.error ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 px-6 py-16 text-center">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-accent text-primary">
              <Radar className="size-6" />
            </div>
            <h2 className="text-lg font-semibold">Você ainda não salvou nenhum lead</h2>
            <p className="max-w-md text-sm text-muted-foreground">
              Em Encontrar Leads, marque as empresas que interessam e clique em “Salvar em Meus Leads”.
            </p>
            <Button asChild className="mt-2">
              <Link href="/encontrar-leads">Encontrar leads</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <LeadsTable
          rows={rows}
          total={total}
          page={page}
          pageSize={PAGE_SIZE}
          filters={filters}
          segments={segments}
          cities={cities}
          statusCounts={counts}
          templates={(templatesRes.data ?? []) as { id: string; name: string; body: string }[]}
          optedOutPhones={optedOut}
          fullCrm={plan ? plan.full_crm : true}
          planName={plan?.name ?? ""}
          waMode={profile?.whatsapp_open_mode ?? "app"}
        />
      )}
    </div>
  );
}
