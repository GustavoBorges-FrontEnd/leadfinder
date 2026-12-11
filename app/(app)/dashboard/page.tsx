import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { BookmarkCheck, MessageCircleReply, Radar, Search, Send, TrendingUp, type LucideIcon } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { FlashToast } from "@/components/flash-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { BarList, ColumnChart, LineChart, type Point } from "@/components/dashboard/charts";
import { requireUser } from "@/lib/auth";
import { cn, numberFormat, percentFormat } from "@/lib/utils";

export const metadata: Metadata = { title: "Dashboard" };

type Stats = {
  leads_found: number;
  leads_saved: number;
  contacts_made: number;
  replies: number;
  leads_converted: number;
  searches_total: number;
};
type Charts = {
  days: number;
  by_day: { date: string; found: number; searches: number; contacts: number }[];
  by_segment: { label: string; value: number }[];
  by_region: { label: string; value: number }[];
};
type Activity = { kind: "search" | "contact"; at: string; title: string; detail: string };

const PERIODS = [7, 30, 90] as const;
const EMPTY_STATS: Stats = { leads_found: 0, leads_saved: 0, contacts_made: 0, replies: 0, leads_converted: 0, searches_total: 0 };

function Kpi({ label, value, icon: Icon, hint, tone = "primary" }: { label: string; value: string; icon: LucideIcon; hint: string; tone?: "primary" | "signal" | "success" | "warning" }) {
  const tones = {
    primary: "bg-primary/10 text-primary",
    signal: "bg-signal/10 text-signal",
    success: "bg-success/10 text-success",
    warning: "bg-warning/10 text-warning",
  };
  return (
    <Card className="transition-shadow hover:shadow-md">
      <CardContent className="flex items-start justify-between gap-4 p-5">
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-muted-foreground">{label}</p>
          <p className="font-display text-3xl font-bold tabular-nums">{value}</p>
          <p className="text-xs text-muted-foreground">{hint}</p>
        </div>
        <div className={cn("flex size-10 items-center justify-center rounded-lg", tones[tone])}>
          <Icon className="size-5" />
        </div>
      </CardContent>
    </Card>
  );
}

const shortDate = (iso: string) => {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
};
const longDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "short" });

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ periodo?: string }> }) {
  const { periodo } = await searchParams;
  const days = PERIODS.find((p) => String(p) === periodo) ?? 30;
  const { supabase, profile } = await requireUser();

  const [statsRes, chartsRes, activityRes] = await Promise.all([
    supabase.rpc("dashboard_stats"),
    supabase.rpc("dashboard_charts", { p_days: days }),
    supabase.rpc("recent_activity", { p_limit: 8 }),
  ]);

  const stats: Stats = { ...EMPTY_STATS, ...((statsRes.data as Partial<Stats> | null) ?? {}) };
  const charts = chartsRes.data as Charts | null;
  const activity = (activityRes.data ?? []) as Activity[];
  const loadError = statsRes.error || chartsRes.error || activityRes.error;
  const conversion = stats.contacts_made > 0 ? stats.leads_converted / stats.contacts_made : 0;
  const firstName = profile?.full_name?.split(" ")[0];

  const foundByDay: Point[] = (charts?.by_day ?? []).map((d) => ({ label: shortDate(d.date), hint: longDate(d.date), value: d.found }));
  const contactsByDay: Point[] = (charts?.by_day ?? []).map((d) => ({ label: shortDate(d.date), hint: longDate(d.date), value: d.contacts }));
  const bySegment: Point[] = charts?.by_segment ?? [];
  const byRegion: Point[] = charts?.by_region ?? [];

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      <Suspense>
        <FlashToast />
      </Suspense>

      <PageHeader title={firstName ? `Olá, ${firstName}` : "Dashboard"} description="Visão geral da sua prospecção." />

      {loadError && (
        <Alert variant="error" title="Não foi possível carregar os indicadores">
          Verifique se as migrations do banco foram aplicadas no Supabase (veja o README).
        </Alert>
      )}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Indicadores">
        <Kpi label="Leads encontrados" value={numberFormat.format(stats.leads_found)} icon={Radar} tone="signal" hint="Somando todas as pesquisas" />
        <Kpi label="Leads salvos" value={numberFormat.format(stats.leads_saved)} icon={BookmarkCheck} hint="Na sua base de leads" />
        <Kpi label="Contatos realizados" value={numberFormat.format(stats.contacts_made)} icon={Send} hint="Conversas abertas no WhatsApp" />
        <Kpi label="Respostas recebidas" value={numberFormat.format(stats.replies)} icon={MessageCircleReply} tone="warning" hint="Registradas em WhatsApp › Histórico" />
        <Kpi label="Pesquisas realizadas" value={numberFormat.format(stats.searches_total)} icon={Search} hint="Desde a criação da conta" />
        <Kpi label="Taxa de conversão" value={percentFormat.format(conversion)} icon={TrendingUp} tone="success" hint="Convertidos ÷ contatos" />
      </section>

      {/* Filtro de período: uma linha acima dos gráficos */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Desempenho</h2>
        <nav className="inline-flex rounded-lg border bg-card p-1" aria-label="Período">
          {PERIODS.map((p) => (
            <Link
              key={p}
              href={`/dashboard?periodo=${p}`}
              scroll={false}
              aria-current={p === days ? "true" : undefined}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs font-semibold transition-colors",
                p === days ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {p} dias
            </Link>
          ))}
        </nav>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <ColumnChart title="Leads encontrados por dia" subtitle={`Últimos ${days} dias`} data={foundByDay} valueLabel="Leads" />
        <LineChart title="Evolução dos contatos" subtitle={`Conversas abertas por dia · últimos ${days} dias`} data={contactsByDay} valueLabel="Contatos" />
        <BarList title="Leads por segmento" subtitle={`Top 8 · últimos ${days} dias`} data={bySegment} valueLabel="Leads" />
        <BarList title="Leads por região" subtitle={`Top 8 cidades · últimos ${days} dias`} data={byRegion} valueLabel="Leads" />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Atividades recentes</CardTitle>
          <CardDescription>Suas últimas pesquisas e contatos.</CardDescription>
        </CardHeader>
        <CardContent>
          {activity.length === 0 ? (
            <div className="relative overflow-hidden rounded-lg border border-dashed px-6 py-12 text-center">
              <div className="relative mx-auto max-w-sm space-y-2">
                <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-accent text-primary">
                  <Radar className="size-6" />
                </div>
                <p className="font-semibold">Nenhuma atividade ainda</p>
                <p className="text-sm text-muted-foreground">Suas pesquisas e contatos pelo WhatsApp vão aparecer aqui.</p>
                <Button asChild className="mt-2">
                  <Link href="/encontrar-leads">Encontrar leads</Link>
                </Button>
              </div>
            </div>
          ) : (
            <ul className="divide-y">
              {activity.map((a, i) => (
                <li key={`${a.at}-${i}`} className="flex items-center gap-3 py-3">
                  <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", a.kind === "search" ? "bg-primary/10 text-primary" : "bg-success/10 text-success")}>
                    {a.kind === "search" ? <Search className="size-4" /> : <Send className="size-4" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{a.title}</p>
                    <p className="truncate text-sm text-muted-foreground">{a.detail}</p>
                  </div>
                  <time className="shrink-0 text-xs text-muted-foreground" dateTime={a.at}>
                    {new Date(a.at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
