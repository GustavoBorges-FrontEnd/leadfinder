"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MessageCircleReply, Send, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/controls";
import { registerReplyAction, undoHistoryAction } from "@/app/(app)/whatsapp/actions";
import { cn } from "@/lib/utils";

export type HistoryItem = {
  id: string;
  direction: "inbound" | "outbound";
  at: string;
  leadId: string | null;
  title: string;
  subtitle: string;
  template: string | null;
  canRegisterReply: boolean;
};

const when = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

export function WhatsappHistory({ items }: { items: HistoryItem[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function run(fn: () => Promise<{ ok: true; message?: string } | { ok: false; error: string }>) {
    startTransition(async () => {
      const r = await fn();
      if (!r.ok) return void toast.error(r.error);
      toast.success(r.message ?? "Feito.");
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Histórico de contatos</CardTitle>
        <CardDescription>
          Cada conversa aberta pela plataforma aparece aqui. Quando o cliente responder no seu WhatsApp, clique em “Registrar resposta” — o lead passa para “Respondeu”.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <div className="rounded-lg border border-dashed px-6 py-10 text-center text-sm text-muted-foreground">
            Nenhum contato ainda. Abra uma conversa em{" "}
            <Link href="/encontrar-leads" className="text-primary hover:underline">Encontrar Leads</Link> ou{" "}
            <Link href="/meus-leads" className="text-primary hover:underline">Meus Leads</Link>.
          </div>
        ) : (
          <ul className="divide-y">
            {items.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center gap-3 py-3">
                <span
                  className={cn(
                    "flex size-9 shrink-0 items-center justify-center rounded-lg",
                    h.direction === "inbound" ? "bg-success/10 text-success" : "bg-primary/10 text-primary",
                  )}
                  aria-hidden
                >
                  {h.direction === "inbound" ? <MessageCircleReply className="size-4" /> : <Send className="size-4" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    {h.direction === "inbound" ? "Resposta registrada · " : ""}
                    {h.title}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {h.subtitle}
                    {h.template ? ` · modelo “${h.template}”` : ""} · {when(h.at)}
                  </p>
                </div>
                {h.direction === "inbound" && <Badge tone="success">Respondeu</Badge>}
                <div className="flex items-center gap-1">
                  {h.canRegisterReply && h.leadId && (
                    <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => registerReplyAction(h.leadId!))}>
                      <MessageCircleReply /> Registrar resposta
                    </Button>
                  )}
                  {h.direction === "outbound" && !h.leadId && (
                    <span className="text-xs text-muted-foreground">Salve em Meus Leads para acompanhar respostas</span>
                  )}
                  <Button size="icon" variant="ghost" disabled={pending} onClick={() => run(() => undoHistoryAction(h.id))} aria-label="Desfazer este registro" title="Desfazer este registro">
                    <Undo2 />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
