"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, Checkbox } from "@/components/ui/controls";
import { updatePlanAction } from "@/app/(app)/admin/actions";

export type AdminPlan = {
  id: string;
  name: string;
  description: string | null;
  price_cents: number | null;
  monthly_search_limit: number;
  advanced_filters: boolean;
  search_history: boolean;
  full_crm: boolean;
  whatsapp_enabled: boolean;
  advanced_reports: boolean;
  active: boolean;
  stripe_price_id: string | null;
};

const FEATURES = [
  ["advanced_filters", "Filtros de avaliação na busca"],
  ["search_history", "Histórico de pesquisas e exportação"],
  ["full_crm", "CRM completo (observações)"],
  ["whatsapp_enabled", "WhatsApp Business oficial"],
  ["advanced_reports", "Relatórios avançados"],
] as const;

function PlanCard({ plan }: { plan: AdminPlan }) {
  const router = useRouter();
  const [p, setP] = useState(plan);
  const [price, setPrice] = useState(plan.price_cents != null ? (plan.price_cents / 100).toFixed(2).replace(".", ",") : "");
  const [pending, startTransition] = useTransition();

  function save() {
    const raw = price.trim().replace(/\./g, "").replace(",", ".");
    const cents = raw === "" ? null : Math.round(Number(raw) * 100);
    if (cents != null && (!Number.isFinite(cents) || cents < 0)) return void toast.error("Preço inválido.");
    startTransition(async () => {
      const r = await updatePlanAction(p.id, {
        name: p.name,
        description: p.description ?? "",
        price_cents: cents,
        monthly_search_limit: Number(p.monthly_search_limit) || 0,
        advanced_filters: p.advanced_filters,
        search_history: p.search_history,
        full_crm: p.full_crm,
        whatsapp_enabled: p.whatsapp_enabled,
        advanced_reports: p.advanced_reports,
        active: p.active,
        stripe_price_id: p.stripe_price_id ?? "",
      });
      if (!r.ok) return void toast.error(r.error);
      toast.success(r.message ?? "Salvo.");
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center justify-between gap-2">
          {plan.name} <Badge tone={p.active ? "success" : "default"}>{p.active ? "Ativo" : "Oculto"}</Badge>
        </CardTitle>
        <p className="font-mono text-xs text-muted-foreground">id: {plan.id}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor={`n-${p.id}`}>Nome</Label>
          <Input id={`n-${p.id}`} value={p.name} maxLength={60} onChange={(e) => setP({ ...p, name: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`d-${p.id}`}>Descrição</Label>
          <Input id={`d-${p.id}`} value={p.description ?? ""} maxLength={300} onChange={(e) => setP({ ...p, description: e.target.value })} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor={`p-${p.id}`}>Preço mensal (R$)</Label>
            <Input id={`p-${p.id}`} inputMode="decimal" placeholder="Definir" value={price} onChange={(e) => setPrice(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`l-${p.id}`}>Pesquisas por mês</Label>
            <Input id={`l-${p.id}`} type="number" min={0} value={p.monthly_search_limit} onChange={(e) => setP({ ...p, monthly_search_limit: Number(e.target.value) })} />
          </div>
        </div>
        <fieldset className="space-y-2">
          <legend className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Recursos</legend>
          {FEATURES.map(([key, label]) => (
            <Checkbox key={key} label={label} checked={p[key]} onChange={(e) => setP({ ...p, [key]: e.target.checked })} />
          ))}
        </fieldset>
        <div className="space-y-1.5">
          <Label htmlFor={`s-${p.id}`}>ID do preço no Stripe</Label>
          <Input id={`s-${p.id}`} placeholder="price_…" value={p.stripe_price_id ?? ""} onChange={(e) => setP({ ...p, stripe_price_id: e.target.value })} />
        </div>
        <Checkbox label="Plano visível para contratação" checked={p.active} onChange={(e) => setP({ ...p, active: e.target.checked })} />
        <Button onClick={save} disabled={pending} className="w-full">
          {pending ? <Loader2 className="animate-spin" /> : <Save />} Salvar plano
        </Button>
      </CardContent>
    </Card>
  );
}

export function PlansEditor({ plans }: { plans: AdminPlan[] }) {
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Mudanças valem na hora para todos os assinantes do plano. O limite de pesquisas é conferido no servidor a cada busca.
      </p>
      <div className="grid gap-4 lg:grid-cols-3">
        {plans.map((p) => (
          <PlanCard key={p.id} plan={p} />
        ))}
      </div>
    </div>
  );
}
