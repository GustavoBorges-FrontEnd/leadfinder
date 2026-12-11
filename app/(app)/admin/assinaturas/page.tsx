import type { Metadata } from "next";
import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/controls";
import { Stat } from "@/components/admin/stat";
import { adminPageClient } from "@/lib/admin";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Assinaturas" };

const STATUS: Record<string, { label: string; tone: "success" | "warning" | "default" | "primary" }> = {
  active: { label: "Ativa", tone: "success" },
  trialing: { label: "Em teste", tone: "primary" },
  past_due: { label: "Pagamento atrasado", tone: "warning" },
  unpaid: { label: "Não paga", tone: "warning" },
  incomplete: { label: "Incompleta", tone: "default" },
  canceled: { label: "Cancelada", tone: "default" },
};
const FILTERS = [
  { value: "ativas", label: "Ativas", statuses: ["active", "trialing"] },
  { value: "problemas", label: "Com problema", statuses: ["past_due", "unpaid", "incomplete"] },
  { value: "canceladas", label: "Canceladas", statuses: ["canceled"] },
  { value: "todas", label: "Todas", statuses: null },
] as const;

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—");

export default async function AdminSubscriptionsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const ctx = await adminPageClient();
  if (!ctx) return null;
  const { status } = await searchParams;
  const filter = FILTERS.find((f) => f.value === status) ?? FILTERS[0];

  let query = ctx.admin
    .from("subscriptions")
    .select("id, user_id, plan_id, status, provider, provider_subscription_id, current_period_start, current_period_end, cancel_at_period_end, created_at")
    .order("created_at", { ascending: false })
    .limit(300);
  if (filter.statuses) query = query.in("status", [...filter.statuses]);

  const [subsRes, plansRes, allRes] = await Promise.all([
    query,
    ctx.admin.from("plans").select("id, name, price_cents"),
    ctx.admin.from("subscriptions").select("status, provider, plan_id").in("status", ["active", "trialing", "past_due", "unpaid"]),
  ]);
  if (subsRes.error) return <Alert variant="error">Não foi possível carregar as assinaturas.</Alert>;

  const subs = subsRes.data ?? [];
  type PlanInfo = { id: string; name: string; price_cents: number | null };
  const plans = new Map<string, PlanInfo>((plansRes.data ?? []).map((p): [string, PlanInfo] => [p.id as string, p as PlanInfo]));
  const ids = [...new Set(subs.map((s) => s.user_id as string))];
  const { data: profiles } = ids.length ? await ctx.admin.from("users_profiles").select("id, email, full_name").in("id", ids) : { data: [] };
  type Who = { email: string; full_name: string | null };
  const who = new Map<string, Who>((profiles ?? []).map((p): [string, Who] => [p.id as string, p as Who]));

  const all = allRes.data ?? [];
  const activePaid = all.filter((s) => ["active", "trialing"].includes(s.status) && s.provider !== "manual");
  const mrr = activePaid.reduce((sum, s) => sum + (plans.get(s.plan_id)?.price_cents ?? 0), 0);
  const missingPrice = activePaid.some((s) => plans.get(s.plan_id)?.price_cents == null);

  return (
    <div className="space-y-6">
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Pagas ativas" value={activePaid.length} />
        <Stat label="Manuais ativas" value={all.filter((s) => ["active", "trialing"].includes(s.status) && s.provider === "manual").length} hint="Cortesias definidas pelo admin" />
        <Stat label="Com problema de pagamento" value={all.filter((s) => ["past_due", "unpaid"].includes(s.status)).length} tone="warning" />
        <Stat label="Receita mensal estimada" value={brl.format(mrr / 100)} hint={missingPrice ? "Há planos sem preço definido" : "Soma dos preços das assinaturas pagas"} />
      </section>

      <nav className="inline-flex flex-wrap rounded-lg border bg-card p-1" aria-label="Filtrar assinaturas">
        {FILTERS.map((f) => (
          <Link
            key={f.value}
            href={`/admin/assinaturas?status=${f.value}`}
            aria-current={f.value === filter.value ? "true" : undefined}
            className={cn("rounded-md px-3 py-1.5 text-xs font-semibold", f.value === filter.value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            {f.label}
          </Link>
        ))}
      </nav>

      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full min-w-[820px] text-sm">
          <thead>
            <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
              <th className="px-4 py-3 font-medium">Usuário</th>
              <th className="px-2 py-3 font-medium">Plano</th>
              <th className="px-2 py-3 font-medium">Status</th>
              <th className="px-2 py-3 font-medium">Origem</th>
              <th className="px-2 py-3 font-medium">Período atual</th>
              <th className="px-4 py-3 font-medium">Criada em</th>
            </tr>
          </thead>
          <tbody>
            {subs.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-12 text-center text-muted-foreground">
                  Nenhuma assinatura {filter.value !== "todas" ? "neste filtro" : "ainda"}. As assinaturas pagas aparecem aqui quando a integração de pagamento estiver ativa.
                </td>
              </tr>
            )}
            {subs.map((s) => {
              const u = who.get(s.user_id);
              const st = STATUS[s.status] ?? { label: s.status, tone: "default" as const };
              return (
                <tr key={s.id} className="border-b last:border-0">
                  <td className="px-4 py-3">
                    <p className="font-medium">{u?.full_name || "Sem nome"}</p>
                    <p className="text-xs text-muted-foreground">{u?.email ?? s.user_id}</p>
                  </td>
                  <td className="px-2 py-3">{plans.get(s.plan_id)?.name ?? s.plan_id}</td>
                  <td className="px-2 py-3">
                    <Badge tone={st.tone}>{st.label}</Badge>
                    {s.cancel_at_period_end && <span className="ml-1.5 text-xs text-muted-foreground">cancela no fim do período</span>}
                  </td>
                  <td className="px-2 py-3">{s.provider === "manual" ? "Manual (admin)" : s.provider === "stripe" ? "Stripe" : s.provider}</td>
                  <td className="px-2 py-3 tabular-nums text-muted-foreground">
                    {date(s.current_period_start)} – {date(s.current_period_end)}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-muted-foreground">{date(s.created_at)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
