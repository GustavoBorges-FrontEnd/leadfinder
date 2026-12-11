import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { BarList, ColumnChart } from "@/components/dashboard/charts";
import { QuotaBar } from "@/components/admin/stat";
import { adminPageClient } from "@/lib/admin";
import { freeQuotaStatus } from "@/lib/google-quota";
import { numberFormat } from "@/lib/utils";

export const metadata: Metadata = { title: "Uso das APIs" };

type Usage = {
  by_day: { date: string; calls: number }[];
  by_action: { action: string; calls: number }[];
  top_users: { user_id: string; email: string | null; calls: number }[];
  quota_blocked: { at: string; email: string | null; kind: string | null }[];
  admin_actions: { at: string; email: string | null; action: string; metadata: Record<string, unknown> }[];
};

const ACTION_LABEL: Record<string, string> = {
  places_text_search: "Páginas de busca (Text Search Enterprise)",
  places_geocode: "Busca por raio (Text Search Pro)",
  places_details_basic: "Meus Leads: nomes (Place Details Pro)",
  places_details_contact: "Meus Leads: telefones (Place Details Enterprise)",
};
const ADMIN_LABEL: Record<string, string> = {
  admin_block_user: "Bloqueou usuário",
  admin_unblock_user: "Desbloqueou usuário",
  admin_grant_admin: "Tornou administrador",
  admin_revoke_admin: "Removeu administrador",
  admin_set_plan: "Alterou plano de usuário",
  admin_update_plan: "Editou plano",
  admin_update_settings: "Alterou configurações",
};

const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

export default async function AdminUsagePage() {
  const ctx = await adminPageClient();
  if (!ctx) return null;
  const [{ data, error }, quota] = await Promise.all([ctx.admin.rpc("admin_api_usage", { p_days: 30 }), freeQuotaStatus().catch(() => null)]);
  if (error || !data) return <Alert variant="error">Não foi possível carregar o uso das APIs. Verifique se a migration 4 foi aplicada.</Alert>;
  const u = data as Usage;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Cota gratuita do Google · mês atual</CardTitle>
          <CardDescription>
            {quota?.enabled
              ? "Trava ligada: ao atingir o limite, o servidor para de chamar o Google e o cliente vê um erro genérico."
              : "Trava DESLIGADA: chamadas acima da faixa gratuita são cobradas pelo Google."}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 sm:grid-cols-2">
          {quota ? (
            <>
              <QuotaBar label="Páginas de busca" sku="Text Search Enterprise · 1.000 grátis" {...quota.textSearch} />
              <QuotaBar label="Buscas por raio" sku="Text Search Pro · 5.000 grátis" {...quota.geocode} />
              <QuotaBar label="Meus Leads: nomes" sku="Place Details Pro · 5.000 grátis" {...quota.detailsBasic} />
              <QuotaBar label="Meus Leads: telefones" sku="Place Details Enterprise · 1.000 grátis" {...quota.detailsContact} />
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Não foi possível consultar o consumo.</p>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <ColumnChart
          title="Chamadas ao Google por dia"
          subtitle="Todas as APIs somadas · últimos 30 dias"
          valueLabel="Chamadas"
          data={u.by_day.map((d) => ({ label: `${d.date.slice(8, 10)}/${d.date.slice(5, 7)}`, hint: new Date(`${d.date}T12:00:00`).toLocaleDateString("pt-BR"), value: Number(d.calls) }))}
        />
        <BarList title="Chamadas por API" subtitle="Últimos 30 dias" valueLabel="Chamadas" data={u.by_action.map((a) => ({ label: ACTION_LABEL[a.action] ?? a.action, value: Number(a.calls) }))} />
        <BarList title="Usuários que mais consomem" subtitle="Chamadas ao Google · últimos 30 dias" valueLabel="Chamadas" data={u.top_users.map((t) => ({ label: t.email ?? t.user_id, value: Number(t.calls) }))} />

        <Card>
          <CardHeader>
            <CardTitle>Bloqueios por cota</CardTitle>
            <CardDescription>Últimas vezes em que um cliente recebeu o erro genérico.</CardDescription>
          </CardHeader>
          <CardContent>
            {u.quota_blocked.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Nenhum bloqueio registrado.</p>
            ) : (
              <ul className="divide-y text-sm">
                {u.quota_blocked.map((b, i) => (
                  <li key={i} className="flex justify-between gap-3 py-2">
                    <span className="truncate">{b.email ?? "—"}</span>
                    <span className="shrink-0 text-muted-foreground">
                      {b.kind === "contact" ? "telefones" : b.kind === "basic" ? "nomes" : "busca"} · {when(b.at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Registro de ações administrativas</CardTitle>
          <CardDescription>Auditoria das últimas 30 ações feitas por administradores.</CardDescription>
        </CardHeader>
        <CardContent>
          {u.admin_actions.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Nenhuma ação registrada.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-4 font-medium">Quando</th>
                    <th className="py-2 pr-4 font-medium">Administrador</th>
                    <th className="py-2 pr-4 font-medium">Ação</th>
                    <th className="py-2 font-medium">Detalhes</th>
                  </tr>
                </thead>
                <tbody>
                  {u.admin_actions.map((a, i) => (
                    <tr key={i} className="border-b last:border-0 align-top">
                      <td className="py-2 pr-4 tabular-nums text-muted-foreground">{when(a.at)}</td>
                      <td className="py-2 pr-4">{a.email ?? "—"}</td>
                      <td className="py-2 pr-4 font-medium">{ADMIN_LABEL[a.action] ?? a.action}</td>
                      <td className="max-w-md py-2 font-mono text-xs text-muted-foreground">
                        {Object.entries(a.metadata ?? {})
                          .filter(([k]) => !["ip", "user_agent"].includes(k))
                          .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
                          .join(" · ")
                          .slice(0, 300)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Total de chamadas ao Google nos últimos 30 dias: {numberFormat.format(u.by_action.reduce((s, a) => s + Number(a.calls), 0))}.
      </p>
    </div>
  );
}
