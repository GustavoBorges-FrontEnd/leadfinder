"use client";

import { useEffect, useState, useTransition } from "react";
import { Copy, FilePlus2, Loader2, MessageSquareText, Save, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { MessageEditor } from "@/components/leads/message-editor";
import { renderMessage, type PlaceResult } from "@/lib/leads/shared";
import { cn } from "@/lib/utils";
import {
  createDefaultTemplateAction,
  deleteTemplateAction,
  duplicateTemplateAction,
  saveTemplateAction,
} from "@/app/(app)/mensagens/actions";

export type Template = { id: string; name: string; body: string; updated_at: string };

/** Valores de exemplo para a prévia — deixam claro onde cada variável entra. */
const SAMPLE: PlaceResult = {
  id: "sample",
  name: "[Nome da empresa]",
  category: null,
  address: null,
  neighborhood: "[Bairro]",
  city: "[Cidade]",
  state: null,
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

type Draft = { id: string | null; name: string; body: string };

export function TemplatesManager({ templates }: { templates: Template[] }) {
  const [selectedId, setSelectedId] = useState<string | null>(templates[0]?.id ?? null);
  const selected = templates.find((t) => t.id === selectedId) ?? null;
  const [draft, setDraft] = useState<Draft | null>(selected ? { id: selected.id, name: selected.name, body: selected.body } : null);
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pending, startTransition] = useTransition();

  // Mantém o editor em sincronia quando a lista muda (após salvar/duplicar/excluir).
  useEffect(() => {
    if (draft?.id === null) return; // novo modelo ainda não salvo
    const t = templates.find((x) => x.id === selectedId);
    setDraft(t ? { id: t.id, name: t.name, body: t.body } : null);
    setConfirmDelete(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, templates]);

  const dirty = draft && (!selected || draft.id === null || draft.name !== selected.name || draft.body !== selected.body);

  function select(id: string) {
    setErrors({});
    setSelectedId(id);
    const t = templates.find((x) => x.id === id);
    if (t) setDraft({ id: t.id, name: t.name, body: t.body });
  }

  function startNew() {
    setErrors({});
    setSelectedId(null);
    setDraft({ id: null, name: "", body: "" });
  }

  function save() {
    if (!draft) return;
    startTransition(async () => {
      const r = await saveTemplateAction(draft);
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        if (r.error) toast.error(r.error);
        return;
      }
      setErrors({});
      toast.success(draft.id ? "Modelo salvo." : "Modelo criado.");
      setDraft((d) => (d ? { ...d, id: r.id ?? d.id } : d));
      setSelectedId(r.id ?? null);
    });
  }

  function duplicate(id: string) {
    startTransition(async () => {
      const r = await duplicateTemplateAction(id);
      if (!r.ok) return void toast.error(r.error);
      toast.success("Modelo duplicado.");
      setSelectedId(r.id ?? null);
    });
  }

  function remove(id: string) {
    startTransition(async () => {
      const r = await deleteTemplateAction(id);
      if (!r.ok) return void toast.error(r.error);
      toast.success("Modelo excluído.");
      const next = templates.find((t) => t.id !== id);
      setSelectedId(next?.id ?? null);
      setConfirmDelete(false);
    });
  }

  function createDefault() {
    startTransition(async () => {
      const r = await createDefaultTemplateAction();
      if (!r.ok) return void toast.error(r.error);
      setSelectedId(r.id ?? null);
    });
  }

  if (templates.length === 0 && !draft) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-3 px-6 py-16 text-center">
          <div className="flex size-12 items-center justify-center rounded-2xl bg-accent text-primary">
            <MessageSquareText className="size-6" />
          </div>
          <h2 className="text-lg font-semibold">Nenhum modelo ainda</h2>
          <p className="max-w-md text-sm text-muted-foreground">
            Crie textos de prospecção para escolher na hora de chamar uma empresa no WhatsApp.
          </p>
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            <Button onClick={createDefault} disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : <FilePlus2 />} Começar com o modelo de exemplo
            </Button>
            <Button variant="outline" onClick={startNew} disabled={pending}>
              Criar do zero
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
      <div className="space-y-3">
        <Button onClick={startNew} variant="outline" className="w-full" disabled={pending}>
          <FilePlus2 /> Novo modelo
        </Button>
        <ul className="space-y-2" aria-label="Modelos">
          {draft?.id === null && (
            <li className="rounded-xl border-2 border-dashed border-primary/50 bg-accent px-4 py-3 text-sm font-medium text-accent-foreground">
              {draft.name || "Novo modelo"}
            </li>
          )}
          {templates.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => select(t.id)}
                aria-current={t.id === selectedId ? "true" : undefined}
                className={cn(
                  "w-full rounded-xl border bg-card px-4 py-3 text-left transition-colors hover:border-primary/40",
                  t.id === selectedId && draft?.id !== null && "border-primary ring-2 ring-primary/15",
                )}
              >
                <p className="truncate text-sm font-semibold">{t.name}</p>
                <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{t.body}</p>
              </button>
            </li>
          ))}
        </ul>
      </div>

      {draft && (
        <Card>
          <CardContent className="space-y-5 p-6">
            <div className="space-y-2">
              <Label htmlFor="tpl-name">Nome do modelo</Label>
              <Input
                id="tpl-name"
                value={draft.name}
                maxLength={120}
                placeholder="Ex.: Apresentação — restaurantes"
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                aria-invalid={errors.name ? true : undefined}
              />
              {errors.name && <p className="text-xs font-medium text-destructive">{errors.name[0]}</p>}
            </div>
            <div className="space-y-2">
              <Label>Mensagem</Label>
              <MessageEditor value={draft.body} onChange={(body) => setDraft({ ...draft, body })} preview={draft.body ? renderMessage(draft.body, SAMPLE, "[Segmento]") : null} />
              {errors.body && <p className="text-xs font-medium text-destructive">{errors.body[0]}</p>}
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t pt-5">
              <Button onClick={save} disabled={pending || !dirty}>
                {pending ? <Loader2 className="animate-spin" /> : <Save />} Salvar
              </Button>
              {draft.id && (
                <Button variant="outline" onClick={() => duplicate(draft.id!)} disabled={pending}>
                  <Copy /> Duplicar
                </Button>
              )}
              {draft.id === null && templates.length > 0 && (
                <Button variant="ghost" onClick={() => select(templates[0].id)} disabled={pending}>
                  <X /> Cancelar
                </Button>
              )}
              {draft.id && (
                <div className="ml-auto flex items-center gap-2">
                  {confirmDelete ? (
                    <>
                      <span className="text-sm text-muted-foreground">Excluir este modelo?</span>
                      <Button variant="destructive" size="sm" onClick={() => remove(draft.id!)} disabled={pending}>
                        Excluir
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(false)}>
                        Não
                      </Button>
                    </>
                  ) : (
                    <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setConfirmDelete(true)} disabled={pending}>
                      <Trash2 /> Excluir
                    </Button>
                  )}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
