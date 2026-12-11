import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { BarList, ColumnChart } from "@/components/dashboard/charts";
import { QuotaBar, Stat } from "@/components/admin/stat";
import { adminPageClient } from "@/lib/admin";
import { freeQuotaStatus } from "@/lib/google-quota";

export const metadata: Metadata = { title: "Visão geral" };

type Overview = {
  users_total: number;
  users_new: number;
  users_active: number;
  users_blocked: number;
  admins: number;
  subscriptions_active: number;
  by_plan: { plan_id: string; name: string; count: number }[];
  searches_month: number;
  searches_failed_month: number;
  leads_found_month: number;
  leads_saved: number;
  contacts_month: number;
  quota_blocked_month: number;
  by_day: { date: string; signups: number; searches: number }[];
};

const short = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const long = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "short" });

export default async function AdminOverviewPage() {
  const ctx = await adminPageClient();
  if (!ctx) return null;

  const [{ data, error }, quota] = await Promise.all([ctx.admin.rpc("admin_overview", { p_days: 30 }), freeQuotaStatus().catch(() => null)]);
  if (error || !data) return <Alert variant="error">Não foi possível carregar os indicadores. Verifique se a migration 4 foi aplicada.</Alert>;
  const o = data as Overview;

  return (
    <div className="space-y-6">
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Usuários">
        <Stat label="Usuários cadastrados" value={o.users_total} hint={`${o.users_new} novos nos últimos 30 dias`} />
        <Stat label="Ativos (30 dias)" value={o.users_active} hint="Fizeram login no período" />
        <Stat label="Assinaturas ativas" value={o.subscriptions_active} hint="Pagas e manuais" />
        <Stat label="Contas bloqueadas" value={o.users_blocked} hint={`${o.admins} administrador(es)`} tone={o.users_blocked ? "warning" : undefined} />
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Uso no mês">
        <Stat label="Pesquisas no mês" value={o.searches_month} hint={o.searches_failed_month ? `${o.searches_failed_month} falharam (não contam no plano)` : "Nenhuma falha"} />
        <Stat label="Leads encontrados no mês" value={o.leads_found_month} />
        <Stat label="Contatos no mês" value={o.contacts_month} hint={`${o.leads_saved} leads salvos no total`} />
        <Stat label="Bloqueios por cota" value={o.quota_blocked_month} hint="Clientes que receberam erro genérico" tone={o.quota_blocked_month ? "destructive" : undefined} />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <ColumnChart title="Novos cadastros por dia" subtitle="Últimos 30 dias" valueLabel="Cadastros" data={o.by_day.map((d) => ({ label: short(d.date), hint: long(d.date), value: d.signups }))} />
        <ColumnChart title="Pesquisas por dia" subtitle="Todos os usuários · últimos 30 dias" valueLabel="Pesquisas" data={o.by_day.map((d) => ({ label: short(d.date), hint: long(d.date), value: d.searches }))} />
        <BarList title="Assinaturas ativas por plano" subtitle="Quem não tem assinatura usa o plano padrão" valueLabel="Assinaturas" data={o.by_plan.map((p) => ({ label: p.name, value: p.count }))} />

        <Card>
          <CardHeader>
            <CardTitle>Cota gratuita do Google</CardTitle>
            <CardDescription>
              Mês atual · trava {quota?.enabled ? "ligada" : "desligada"} ·{" "}
              <Link href="/admin/uso" className="text-primary hover:underline">ver detalhes</Link>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {quota ? (
              <>
                <QuotaBar label="Páginas de busca" sku="Text Search Enterprise" {...quota.textSearch} />
                <QuotaBar label="Buscas por raio" sku="Text Search Pro" {...quota.geocode} />
                <QuotaBar label="Meus Leads: nomes" sku="Place Details Pro" {...quota.detailsBasic} />
                <QuotaBar label="Meus Leads: telefones" sku="Place Details Enterprise" {...quota.detailsContact} />
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Não foi possível consultar o consumo.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
