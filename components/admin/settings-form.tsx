"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Checkbox, Select, Textarea } from "@/components/ui/controls";
import { updateSettingsAction } from "@/app/(app)/admin/actions";
import type { PlatformSettings } from "@/lib/settings";

const CAPS = [
  ["google_text_search_cap", "Páginas de busca por mês", "Text Search Enterprise — grátis até 1.000"],
  ["google_geocode_cap", "Buscas por raio por mês", "Text Search Pro — grátis até 5.000"],
  ["google_details_basic_cap", "Meus Leads: nomes por mês", "Place Details Pro — grátis até 5.000"],
  ["google_details_contact_cap", "Meus Leads: telefones por mês", "Place Details Enterprise — grátis até 1.000"],
] as const;
const FREE_LIMITS: Record<(typeof CAPS)[number][0], number> = {
  google_text_search_cap: 1000,
  google_geocode_cap: 5000,
  google_details_basic_cap: 5000,
  google_details_contact_cap: 1000,
};

export function SettingsForm({ initial, plans }: { initial: PlatformSettings; plans: { id: string; name: string }[] }) {
  const router = useRouter();
  const [s, setS] = useState(initial);
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof PlatformSettings>(k: K, v: PlatformSettings[K]) => setS((prev) => ({ ...prev, [k]: v }));
  const overFree = s.google_free_tier_only && CAPS.some(([k]) => s[k] > FREE_LIMITS[k]);

  function save() {
    startTransition(async () => {
      const r = await updateSettingsAction(s);
      if (!r.ok) return void toast.error(r.error);
      toast.success(r.message ?? "Salvo.");
      router.refresh();
    });
  }

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <Card>
        <CardHeader>
          <CardTitle>Fonte de dados da busca</CardTitle>
          <CardDescription>De onde vêm as empresas em Encontrar Leads. A troca vale na hora para todos os usuários.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          {(
            [
              ["osm", "OpenStreetMap", "Gratuito, sem cartão. Dados podem ser salvos e exportados para Excel. Menos empresas e sem avaliações."],
              ["google", "Google Maps", "Mais empresas, telefones e avaliações. Exige chave e cartão no Google Cloud (a trava abaixo mantém em R$ 0). Não permite exportar dados."],
            ] as const
          ).map(([value, label, hint]) => (
            <label key={value} className="cursor-pointer rounded-lg border p-4 text-sm transition-colors has-[:checked]:border-primary has-[:checked]:bg-accent">
              <input type="radio" name="provider" value={value} checked={s.search_provider === value} onChange={() => set("search_provider", value)} className="sr-only" />
              <span className="block font-semibold">{label}</span>
              <span className="mt-1 block text-xs text-muted-foreground">{hint}</span>
            </label>
          ))}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Cadastro e planos</CardTitle>
            <CardDescription>Quem pode entrar e com qual plano começa.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Checkbox label="Permitir novos cadastros" checked={s.signup_enabled} onChange={(e) => set("signup_enabled", e.target.checked)} />
            <p className="text-xs text-muted-foreground">
              Desligado, a página de cadastro mostra “cadastros fechados”. Para bloquear também pela API do Supabase, desative
              “Allow new users to sign up” em Authentication › Sign In / Providers.
            </p>
            <div className="space-y-1.5">
              <Label htmlFor="default-plan">Plano de quem não tem assinatura</Label>
              <Select id="default-plan" value={s.default_plan_id} onChange={(e) => set("default_plan_id", e.target.value)}>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Aviso para todos os usuários</CardTitle>
            <CardDescription>Aparece no topo de todas as páginas internas. Deixe vazio para não mostrar.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            <Label htmlFor="announcement" className="sr-only">Aviso</Label>
            <Textarea id="announcement" rows={4} maxLength={500} value={s.announcement} onChange={(e) => set("announcement", e.target.value)} placeholder="Ex.: Manutenção programada no domingo, das 8h às 10h." />
            <p className="text-right text-xs text-muted-foreground tabular-nums">{s.announcement.length}/500</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Google Maps Platform</CardTitle>
          <CardDescription>Limites mensais da trava (somando todos os usuários) e tamanho de cada pesquisa.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <Checkbox
            label="Trava da faixa gratuita ligada (o servidor para de chamar o Google ao atingir os limites abaixo)"
            checked={s.google_free_tier_only}
            onChange={(e) => set("google_free_tier_only", e.target.checked)}
          />
          {!s.google_free_tier_only && (
            <Alert variant="warning" title="Trava desligada">
              Sem a trava, tudo que passar da faixa gratuita é cobrado na sua conta do Google Cloud. Use os limites dos planos para controlar o custo e mantenha um alerta de orçamento no Google Cloud.
            </Alert>
          )}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {CAPS.map(([key, label, hint]) => (
              <div key={key} className="space-y-1.5">
                <Label htmlFor={key}>{label}</Label>
                <Input id={key} type="number" min={0} value={s[key]} onChange={(e) => set(key, Math.max(0, Math.floor(Number(e.target.value) || 0)))} disabled={!s.google_free_tier_only} />
                <p className="text-[11px] text-muted-foreground">{hint}</p>
              </div>
            ))}
          </div>
          {overFree && (
            <Alert variant="warning">Algum limite está acima da faixa gratuita do Google: o que passar dela será cobrado.</Alert>
          )}
          <div className="max-w-xs space-y-1.5">
            <Label htmlFor="max-pages">Páginas de 20 resultados por pesquisa</Label>
            <Select id="max-pages" value={String(s.google_max_pages)} onChange={(e) => set("google_max_pages", Number(e.target.value))}>
              <option value="1">1 página (até 20 empresas)</option>
              <option value="2">2 páginas (até 40 empresas)</option>
              <option value="3">3 páginas (até 60 empresas)</option>
            </Select>
            <p className="text-[11px] text-muted-foreground">Cada página consome 1 chamada de “Páginas de busca”.</p>
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : <Save />} Salvar configurações
        </Button>
      </div>
    </form>
  );
}
