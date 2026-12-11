"use client";

import { useState, useTransition } from "react";
import { Loader2, MonitorSmartphone, Save, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/controls";
import { saveWhatsappSettingsAction } from "@/app/(app)/whatsapp/actions";
import { DEFAULT_MESSAGE, normalizeBrPhone, renderMessage, whatsappLink, type PlaceResult, type WhatsAppMode } from "@/lib/leads/shared";
import { cn } from "@/lib/utils";

/** Empresa fictícia usada só na mensagem de teste. */
const TEST_PLACE: PlaceResult = {
  id: "teste",
  name: "Empresa Teste",
  category: null,
  address: null,
  neighborhood: "Centro",
  city: "Teresópolis",
  state: "RJ",
  phone: null,
  phoneIntl: null,
  website: null,
  rating: null,
  reviews: null,
  lat: null,
  lng: null,
  mapsUrl: null,
  distanceKm: null,
};

function formatBr(d: string) {
  const n = d.startsWith("55") ? d.slice(2) : d;
  if (n.length === 11) return `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}`;
  if (n.length === 10) return `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}`;
  return d;
}

export function WhatsappSettings({ number, mode, templates }: { number: string; mode: WhatsAppMode; templates: { id: string; name: string; body: string }[] }) {
  const [phone, setPhone] = useState(number ? formatBr(number) : "");
  const [openMode, setOpenMode] = useState<WhatsAppMode>(mode);
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? "");
  const [pending, startTransition] = useTransition();

  const savedPhone = number;
  const body = templates.find((t) => t.id === templateId)?.body ?? DEFAULT_MESSAGE;
  const preview = renderMessage(body, TEST_PLACE, "Restaurantes");
  const testNumber = normalizeBrPhone(phone);
  const testLink = testNumber ? whatsappLink(testNumber, preview, openMode) : null;
  const dirty = (normalizeBrPhone(phone) ?? "") !== savedPhone || openMode !== mode;

  function save() {
    startTransition(async () => {
      const r = await saveWhatsappSettingsAction(phone, openMode);
      if (!r.ok) return void toast.error(r.error);
      toast.success(r.message ?? "Salvo.");
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Seu WhatsApp</CardTitle>
          <CardDescription>As conversas abrem no WhatsApp em que você estiver conectado neste aparelho.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor="wa-number">Seu número (para receber o teste)</Label>
            <Input id="wa-number" type="tel" inputMode="tel" placeholder="(21) 98930-2715" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={20} />
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Abrir as conversas no</legend>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ["app", "Aplicativo", "Celular ou WhatsApp Desktop"],
                  ["web", "WhatsApp Web", "No navegador do computador"],
                ] as const
              ).map(([value, label, hint]) => (
                <label
                  key={value}
                  className={cn(
                    "cursor-pointer rounded-lg border p-3 text-sm transition-colors has-[:checked]:border-primary has-[:checked]:bg-accent",
                  )}
                >
                  <input type="radio" name="wa-mode" value={value} checked={openMode === value} onChange={() => setOpenMode(value)} className="sr-only" />
                  <span className="flex items-center gap-1.5 font-semibold">
                    <MonitorSmartphone className="size-4" /> {label}
                  </span>
                  <span className="block text-xs text-muted-foreground">{hint}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <Button onClick={save} disabled={pending || !dirty}>
            {pending ? <Loader2 className="animate-spin" /> : <Save />} Salvar
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Mensagem de teste</CardTitle>
          <CardDescription>Envie para o seu próprio número e veja como o cliente vai receber.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {templates.length > 0 && (
            <Select aria-label="Modelo" value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          )}
          <div className="rounded-lg bg-[#E7FFDB] p-3 text-sm text-[#111B21] dark:bg-[#005C4B] dark:text-[#E9EDEF]">
            <p className="whitespace-pre-wrap">{preview}</p>
          </div>
          <p className="text-xs text-muted-foreground">Os dados da “Empresa Teste” substituem as variáveis só neste teste.</p>
          {testLink ? (
            <Button asChild className="bg-[#178A2E] hover:bg-[#14772A]">
              <a href={testLink} target="_blank" rel="noopener noreferrer">
                <Send /> Enviar teste para {formatBr(testNumber!)}
              </a>
            </Button>
          ) : (
            <Button disabled>
              <Send /> Informe seu número para testar
            </Button>
          )}
        </CardContent>
      </Card>

      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>Boas práticas para não ter o número bloqueado</CardTitle>
          <CardDescription>O WhatsApp normal não foi feito para prospecção em massa. Estes cuidados reduzem denúncias e bloqueios.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
            <li>• Comece devagar: poucas conversas por dia num número novo, aumentando aos poucos.</li>
            <li>• Personalize: use o nome da empresa e fale do negócio dela, não só uma mensagem genérica.</li>
            <li>• Ofereça sair: inclua algo como “se não quiser mais receber, é só avisar”.</li>
            <li>• Respeite quem pediu para parar: use “Não contatar” — o botão some para aquele número.</li>
            <li>• Prefira celulares (selo “Celular”): fixos normalmente não têm WhatsApp.</li>
            <li>• Registre as respostas abaixo para acompanhar seus resultados.</li>
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
