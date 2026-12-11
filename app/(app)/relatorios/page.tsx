import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Lock } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/controls";
import { BarList } from "@/components/dashboard/charts";
import { ExportPanel } from "@/components/reports/export-panel";
import { requireUser } from "@/lib/auth";
import { getUserPlan } from "@/lib/plans";
import { REPORT_PERIODS, STATUS_LABEL, sinceDate, type ReportRow } from "@/lib/reports";
import { cn, numberFormat, percentFormat } from "@/lib/utils";

export const metadata: Metadata = { title: "Relatórios" };

const PAGE_SIZE = 20;

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ periodo?: string; pagina?: string }> }) {
  const sp = await searchParams;
  const period = REPORT_PERIODS.some((p) => p.value === sp.periodo) ? sp.periodo! : "30";
  const page = Math.max(1, Number(sp.pagina) || 1);
  const { user, supabase } = await requireUser();

  const plan = process.env.SUPABASE_SERVICE_ROLE_KEY ? await getUserPlan(user.id).catch(() => null) : null;
  const historyAllowed = plan ? plan.search_history : true;

  let query = supabase
    .from("search_report")
    .select("id, created_at, segment, country, state, city, neighborhood, radius_km, filters, status, results_count, contacts_count")
    .order("created_at", { ascending: false })
    .limit(5000);
  const since = sinceDate(period);
  if (since) query = query.gte("created_at", since);
  const { data, error } = await query;
  const rows = (data ?? []) as ReportRow[];

  const ok = rows.filter((r) => r.status !== "failed");
  const found = ok.reduce((s, r) => s + r.results_count, 0);
  const contacts = ok.reduce((s, r) => s + r.contacts_count, 0);
  const rank = (key: (r: ReportRow) => string) => {
    const m = new Map<string, number>();
    for (const r of ok) m.set(key(r), (m.get(key(r)) ?? 0) + r.results_count);
    return [...m].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([label, value]) => ({ label, value }));
  };
  const bySegment = rank((r) => r.segment);
  const byRegion = rank((r) => [r.city, r.state].filter(Boolean).join(" – ") || "Sem cidade");
  const segmentsCount = new Set(ok.map((r) => r.segment)).size;
  const regionsCount = new Set(ok.map((r) => `${r.city}|${r.state}`)).size;

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, totalPages);
  const pageRows = rows.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const periodLabel = REPORT_PERIODS.find((p) => p.value === period)!.label.toLowerCase();
  const link = (p: Record<string, string | number>) => `/relatorios?${new URLSearchParams({ periodo: period, ...Object.fromEntries(Object.entries(p).map(([k, v]) => [k, String(v)])) })}`;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        title="Relatórios"
        description="Histórico das suas pesquisas e dos contatos feitos a partir delas."
        actions={
          <nav className="inline-flex flex-wrap rounded-lg border bg-card p-1" aria-label="Período">
            {REPORT_PERIODS.map((p) => (
              <Link
                key={p.value}
                href={`/relatorios?periodo=${p.value}`}
                aria-current={p.value === period ? "true" : undefined}
                className={cn(
                  "rounded-md px-3 py-1.5 text-xs font-semibold transition-colors",
                  p.value === period ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {p.label}
              </Link>
            ))}
          </nav>
        }
      />

      {error && <Alert variant="error">Não foi possível carregar o relatório. Verifique se a migration 2 foi aplicada.</Alert>}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Resumo">
        {[
          { label: "Pesquisas", value: numberFormat.format(ok.length), hint: `${segmentsCount} segmentos · ${regionsCount} regiões` },
          { label: "Leads encontrados", value: numberFormat.format(found), hint: periodLabel },
          { label: "Contatos realizados", value: numberFormat.format(contacts), hint: "Conversas abertas no WhatsApp" },
          { label: "Taxa de contato", value: percentFormat.format(found ? contacts / found : 0), hint: "Contatos ÷ leads encontrados" },
        ].map((k) => (
          <Card key={k.label}>
            <CardContent className="space-y-1.5 p-5">
              <p className="text-sm font-medium text-muted-foreground">{k.label}</p>
              <p className="font-display text-3xl font-bold tabular-nums">{k.value}</p>
              <p className="text-xs text-muted-foreground">{k.hint}</p>
            </CardContent>
          </Card>
        ))}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <BarList title="Segmentos pesquisados" subtitle={`Leads encontrados · ${periodLabel}`} data={bySegment} valueLabel="Leads" />
        <BarList title="Regiões pesquisadas" subtitle={`Leads encontrados · ${periodLabel}`} data={byRegion} valueLabel="Leads" />
      </div>

      {!historyAllowed ? (
        <Alert variant="info" title={`Histórico e exportação não incluídos no plano ${plan?.name}`}>
          <span className="inline-flex items-center gap-1.5">
            <Lock className="size-3.5" /> O histórico detalhado de pesquisas e o download em Excel fazem parte dos planos Profissional e Premium.
          </span>
        </Alert>
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Exportar relatório</CardTitle>
              <CardDescription>
                Planilha com o histórico de pesquisas ({periodLabel}) e uma aba de resumo por segmento e região.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ExportPanel period={period} disabled={rows.length === 0} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Histórico de pesquisas</CardTitle>
              <CardDescription>{numberFormat.format(rows.length)} pesquisas · {periodLabel}</CardDescription>
            </CardHeader>
            <CardContent>
              {rows.length === 0 ? (
                <p className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">Nenhuma pesquisa no período.</p>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[720px] text-sm">
                      <thead>
                        <tr className="border-b text-left text-xs text-muted-foreground">
                          <th className="py-2 pr-4 font-medium">Data</th>
                          <th className="py-2 pr-4 font-medium">Segmento</th>
                          <th className="py-2 pr-4 font-medium">Região</th>
                          <th className="py-2 pr-4 text-right font-medium">Encontrados</th>
                          <th className="py-2 pr-4 text-right font-medium">Contatos</th>
                          <th className="py-2 font-medium">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pageRows.map((r) => (
                          <tr key={r.id} className="border-b last:border-0">
                            <td className="py-2.5 pr-4 tabular-nums text-muted-foreground">
                              {new Date(r.created_at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })}
                            </td>
                            <td className="py-2.5 pr-4 font-medium">{r.segment}</td>
                            <td className="py-2.5 pr-4">
                              {[r.neighborhood, r.city, r.state].filter(Boolean).join(", ") || "—"}
                              {r.radius_km != null && <span className="text-muted-foreground"> · {Number(r.radius_km)} km</span>}
                            </td>
                            <td className="py-2.5 pr-4 text-right tabular-nums">{numberFormat.format(r.results_count)}</td>
                            <td className="py-2.5 pr-4 text-right tabular-nums">{numberFormat.format(r.contacts_count)}</td>
                            <td className="py-2.5">
                              <Badge tone={r.status === "completed" ? "success" : r.status === "failed" ? "default" : "warning"}>{STATUS_LABEL[r.status]}</Badge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {totalPages > 1 && (
                    <nav className="mt-4 flex items-center justify-between" aria-label="Paginação">
                      <p className="text-sm tabular-nums text-muted-foreground">
                        Página {current} de {totalPages}
                      </p>
                      <div className="flex gap-1">
                        {current > 1 ? (
                          <Button asChild variant="outline" size="icon">
                            <Link href={link({ pagina: current - 1 })} aria-label="Página anterior"><ChevronLeft /></Link>
                          </Button>
                        ) : (
                          <Button variant="outline" size="icon" disabled aria-label="Página anterior"><ChevronLeft /></Button>
                        )}
                        {current < totalPages ? (
                          <Button asChild variant="outline" size="icon">
                            <Link href={link({ pagina: current + 1 })} aria-label="Próxima página"><ChevronRight /></Link>
                          </Button>
                        ) : (
                          <Button variant="outline" size="icon" disabled aria-label="Próxima página"><ChevronRight /></Button>
                        )}
                      </div>
                    </nav>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
