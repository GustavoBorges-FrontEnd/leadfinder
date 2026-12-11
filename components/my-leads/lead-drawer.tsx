"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Ban, ExternalLink, Globe, History, Loader2, Lock, MapPin, Phone, Save, Send, Star, StickyNote, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert } from "@/components/ui/alert";
import { Badge, Select, Textarea } from "@/components/ui/controls";
import { useGoogleContact, type GoogleBasic } from "@/components/my-leads/google-data";
import {
  addNoteAction,
  deleteLeadsAction,
  deleteNoteAction,
  getLeadTimelineAction,
  logLeadContactAction,
  updateLeadAction,
  updateStatusAction,
} from "@/app/(app)/meus-leads/actions";
import { markDoNotContactAction } from "@/app/(app)/encontrar-leads/actions";
import { DEFAULT_MESSAGE, digitsOnly, phoneKind, renderMessage, whatsappLink, type PlaceResult } from "@/lib/leads/shared";
import { mapsLinkFromPlaceId, statusLabel, type LeadRow } from "@/lib/leads/crm";
import { LEAD_STATUSES } from "@/types";
import { cn, numberFormat } from "@/lib/utils";

type Props = {
  lead: LeadRow;
  basic: { status: "ok"; data: GoogleBasic } | { status: "missing" } | undefined;
  templates: { id: string; name: string; body: string }[];
  optedOutPhones: string[];
  fullCrm: boolean;
  planName: string;
  waMode: "app" | "web";
  onClose: () => void;
  onChanged: () => void;
};

type Timeline = Awaited<ReturnType<typeof getLeadTimelineAction>>;

/** Número digitado pelo usuário → formato internacional (assume Brasil para 10–11 dígitos). */
function normalizeUserPhone(raw: string | null) {
  const d = digitsOnly(raw);
  if (!d) return null;
  if (d.length === 10 || d.length === 11) return `+55${d}`;
  return `+${d}`;
}

const fmt = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

export function LeadDrawer({ lead, basic, templates, optedOutPhones, fullCrm, planName, waMode, onClose, onChanged }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const g = basic?.status === "ok" ? basic.data : null;
  // Telefone/site: OpenStreetMap já vem guardado; Google é consultado ao abrir o lead.
  const isOsm = lead.source === "openstreetmap";
  const contact = useGoogleContact(lead.id, lead.source === "google_places" && Boolean(lead.place_id));
  const c = isOsm
    ? { phone: lead.phone, phoneIntl: lead.phone_e164, website: lead.website, rating: null as number | null, reviews: null as number | null }
    : contact.entry?.status === "ok"
      ? contact.entry.data
      : null;

  const [form, setForm] = useState({
    label: lead.label ?? "",
    contactName: lead.contact_name ?? "",
    contactPhone: lead.contact_phone ?? "",
    contactEmail: lead.contact_email ?? "",
  });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[] | undefined>>({});
  const [templateId, setTemplateId] = useState<string | null>(templates[0]?.id ?? null);
  const [message, setMessage] = useState(templates[0]?.body ?? DEFAULT_MESSAGE);
  const [timeline, setTimeline] = useState<Timeline | null>(null);
  const [note, setNote] = useState("");
  const [optedOut, setOptedOut] = useState(new Set(optedOutPhones));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pending, startTransition] = useTransition();

  const loadTimeline = () => getLeadTimelineAction(lead.id).then(setTimeline);
  useEffect(() => {
    loadTimeline();
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lead.id]);

  // Telefone para o WhatsApp: o informado pelo usuário tem prioridade sobre o do Google.
  const userPhone = normalizeUserPhone(lead.contact_phone);
  const phoneIntl = userPhone ?? c?.phoneIntl ?? null;
  const isOptedOut = phoneIntl ? optedOut.has(digitsOnly(phoneIntl)) || lead.whatsapp_opt_out : lead.whatsapp_opt_out;
  const placeLike: PlaceResult = {
    id: lead.id,
    name: g?.name ?? lead.label ?? "",
    category: g?.category ?? null,
    address: g?.address ?? null,
    neighborhood: g?.neighborhood ?? lead.neighborhood,
    city: g?.city ?? lead.city,
    state: g?.state ?? lead.state,
    phone: null,
    phoneIntl,
    website: null,
    rating: null,
    reviews: null,
    lat: null,
    lng: null,
    mapsUrl: null,
    distanceKm: null,
  };
  const rendered = renderMessage(message, placeLike, lead.segment ?? "");
  const wa = phoneIntl ? whatsappLink(phoneIntl, rendered, waMode) : null;
  const kind = phoneKind(phoneIntl);

  function saveForm() {
    startTransition(async () => {
      const r = await updateLeadAction(lead.id, form);
      if (!r.ok) {
        setFieldErrors("fieldErrors" in r ? r.fieldErrors : {});
        return void toast.error(r.error);
      }
      setFieldErrors({});
      toast.success("Dados salvos.");
      onChanged();
    });
  }

  function changeStatus(status: string) {
    startTransition(async () => {
      const r = await updateStatusAction([lead.id], status);
      if (!r.ok) return void toast.error(r.error);
      toast.success(`Status: ${statusLabel(status)}`);
      onChanged();
      loadTimeline();
    });
  }

  function addNote() {
    startTransition(async () => {
      const r = await addNoteAction(lead.id, note);
      if (!r.ok) return void toast.error(r.error);
      setNote("");
      loadTimeline();
    });
  }

  function removeNote(id: string) {
    startTransition(async () => {
      const r = await deleteNoteAction(id);
      if (!r.ok) return void toast.error(r.error);
      loadTimeline();
    });
  }

  function contacted() {
    logLeadContactAction(lead.id, templateId).then(() => {
      onChanged();
      loadTimeline();
    });
  }

  function doNotContact() {
    if (!phoneIntl) return;
    startTransition(async () => {
      const r = await markDoNotContactAction(phoneIntl);
      if (!r.ok) return void toast.error(r.error);
      setOptedOut((s) => new Set(s).add(digitsOnly(phoneIntl)));
      toast.success("Marcado como “não contatar”.");
    });
  }

  function remove() {
    startTransition(async () => {
      const r = await deleteLeadsAction([lead.id]);
      if (!r.ok) return void toast.error(r.error);
      toast.success("Lead excluído.");
      onClose();
      onChanged();
    });
  }

  const events =
    timeline?.ok
      ? [
          ...timeline.history.map((h) => ({ at: h.changed_at, text: h.from_status ? `${statusLabel(h.from_status)} → ${statusLabel(h.to_status)}` : `Salvo como ${statusLabel(h.to_status)}`, icon: "status" as const })),
          ...timeline.contacts.map((m) => ({ at: m.created_at, text: "Conversa aberta no WhatsApp", icon: "contact" as const })),
        ].sort((a, b) => b.at.localeCompare(a.at))
      : [];

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="lead-title">
      <div className="absolute inset-0 bg-navy-950/50 backdrop-blur-sm animate-in fade-in" onClick={onClose} aria-hidden />
      <aside className="relative flex h-full w-full max-w-xl flex-col bg-background shadow-2xl animate-in slide-in-from-right duration-300">
        <header className="flex items-start gap-3 border-b bg-card px-6 py-5">
          <div className="min-w-0 flex-1 space-y-1">
            <h2 id="lead-title" className="truncate text-lg font-bold">
              {g?.name ?? lead.label ?? "Lead"}
            </h2>
            <div className="flex flex-wrap gap-1.5">
              {g?.category && <Badge>{g.category}</Badge>}
              {lead.segment && <Badge tone="primary">{lead.segment}</Badge>}
              {g?.closed && <Badge tone="warning">Fechada definitivamente</Badge>}
            </div>
          </div>
          <Button ref={closeRef} variant="ghost" size="icon" onClick={onClose} aria-label="Fechar">
            <X />
          </Button>
        </header>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
          {/* Dados do Google (consultados agora, não salvos) */}
          <section className="space-y-2 text-sm">
            {g?.address && (
              <p className="flex gap-2 text-muted-foreground">
                <MapPin className="mt-0.5 size-4 shrink-0" /> {g.address}
              </p>
            )}
            {contact.loading && (
              <p className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Carregando telefone e site…
              </p>
            )}
            {contact.error && <Alert variant="warning">{contact.error}</Alert>}
            {c?.phone && (
              <p className="flex items-center gap-2">
                <Phone className="size-4 text-muted-foreground" /> {c.phone}
                {phoneKind(c.phoneIntl) === "mobile" && <Badge tone="success">Celular</Badge>}
                {phoneKind(c.phoneIntl) === "landline" && <Badge>Fixo</Badge>}
              </p>
            )}
            {c?.website && (
              <p className="flex items-center gap-2">
                <Globe className="size-4 text-muted-foreground" />
                <a href={c.website} target="_blank" rel="noopener noreferrer" className="truncate text-primary hover:underline">
                  {c.website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
                </a>
              </p>
            )}
            {c?.rating != null && (
              <p className="flex items-center gap-2">
                <Star className="size-4 fill-warning text-warning" /> {c.rating.toFixed(1)} <span className="text-muted-foreground">({numberFormat.format(c.reviews ?? 0)} avaliações)</span>
              </p>
            )}
            {lead.place_id && (
              <a href={g?.mapsUrl ?? mapsLinkFromPlaceId(lead.place_id)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-primary hover:underline">
                <ExternalLink className="size-4" /> {isOsm ? "Ver no OpenStreetMap" : "Abrir no Google Maps"}
              </a>
            )}
            <p className="text-[11px] text-muted-foreground">
              {isOsm ? "Dados do OpenStreetMap © colaboradores (ODbL)." : "Dados do Google Maps, consultados agora e não armazenados."}
            </p>
          </section>

          {/* Status */}
          <section className="space-y-2">
            <Label htmlFor="lead-status">Status da prospecção</Label>
            <Select id="lead-status" value={lead.status} onChange={(e) => changeStatus(e.target.value)} disabled={pending}>
              {LEAD_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </Select>
          </section>

          {/* WhatsApp */}
          <section className="space-y-3 rounded-xl border bg-card p-4">
            <h3 className="font-sans text-sm font-semibold">Contato pelo WhatsApp</h3>
            {isOptedOut ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Ban className="size-4" /> Este contato pediu para não ser procurado.
              </p>
            ) : !phoneIntl ? (
              <p className="text-sm text-muted-foreground">
                {contact.loading ? "Aguardando o telefone…" : "Sem telefone. Informe um telefone de contato abaixo para habilitar o WhatsApp."}
              </p>
            ) : (
              <>
                {templates.length > 0 && (
                  <Select
                    aria-label="Modelo de mensagem"
                    value={templateId ?? ""}
                    onChange={(e) => {
                      const t = templates.find((x) => x.id === e.target.value);
                      setTemplateId(t?.id ?? null);
                      if (t) setMessage(t.body);
                    }}
                  >
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </Select>
                )}
                <Textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={4} maxLength={1000} aria-label="Mensagem" />
                <div className="rounded-lg bg-[#E7FFDB] p-3 text-sm text-[#111B21] dark:bg-[#005C4B] dark:text-[#E9EDEF]">
                  <p className="whitespace-pre-wrap">{rendered}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {wa && (
                    <Button asChild className={kind === "landline" ? "" : "bg-[#178A2E] hover:bg-[#14772A]"} variant={kind === "landline" ? "outline" : "default"}>
                      <a href={wa} target="_blank" rel="noopener noreferrer" onClick={contacted}>
                        <Send /> {kind === "landline" ? "Tentar no WhatsApp" : "Abrir no WhatsApp"}
                      </a>
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" onClick={doNotContact} disabled={pending}>
                    <Ban /> Não contatar
                  </Button>
                  <span className="text-xs text-muted-foreground">{userPhone ? "Usando o telefone que você informou." : isOsm ? "Usando o telefone do cadastro da empresa." : "Usando o telefone do Google."}</span>
                </div>
              </>
            )}
          </section>

          {/* Dados do usuário */}
          <section className="space-y-3">
            <h3 className="font-sans text-sm font-semibold">Seus dados sobre este lead</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {(
                [
                  ["label", "Identificação", "Ex.: Pizzaria do centro", "text"],
                  ["contactName", "Pessoa de contato", "Nome do responsável", "text"],
                  ["contactPhone", "Telefone de contato", "(21) 99999-9999", "tel"],
                  ["contactEmail", "E-mail", "contato@empresa.com", "email"],
                ] as const
              ).map(([key, label, ph, type]) => (
                <div key={key} className="space-y-1.5">
                  <Label htmlFor={`f-${key}`}>{label}</Label>
                  <Input id={`f-${key}`} type={type} placeholder={ph} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} aria-invalid={fieldErrors[key] ? true : undefined} />
                  {fieldErrors[key] && <p className="text-xs text-destructive">{fieldErrors[key]![0]}</p>}
                </div>
              ))}
            </div>
            <Button size="sm" onClick={saveForm} disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : <Save />} Salvar dados
            </Button>
          </section>

          {/* Observações */}
          <section className="space-y-3">
            <h3 className="flex items-center gap-2 font-sans text-sm font-semibold">
              <StickyNote className="size-4" /> Observações
            </h3>
            {!fullCrm ? (
              <p className="flex items-center gap-2 rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
                <Lock className="size-4" /> Observações e histórico completo fazem parte dos planos Profissional e Premium{planName ? ` (seu plano: ${planName})` : ""}.
              </p>
            ) : (
              <>
                <div className="space-y-2">
                  <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={5000} placeholder="Ex.: Falei com a gerente, retornar na sexta." aria-label="Nova observação" />
                  <Button size="sm" variant="outline" onClick={addNote} disabled={pending || !note.trim()}>
                    Adicionar observação
                  </Button>
                </div>
                <ul className="space-y-2">
                  {timeline?.ok &&
                    timeline.notes.map((n) => (
                      <li key={n.id} className="group rounded-lg border bg-card p-3 text-sm">
                        <p className="whitespace-pre-wrap">{n.content}</p>
                        <div className="mt-1.5 flex items-center justify-between text-xs text-muted-foreground">
                          <time dateTime={n.created_at}>{fmt(n.created_at)}</time>
                          <button type="button" onClick={() => removeNote(n.id)} className="opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100 focus:opacity-100" aria-label="Excluir observação">
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      </li>
                    ))}
                </ul>
              </>
            )}
          </section>

          {/* Histórico */}
          <section className="space-y-3">
            <h3 className="flex items-center gap-2 font-sans text-sm font-semibold">
              <History className="size-4" /> Histórico
            </h3>
            {!timeline ? (
              <div className="h-16 animate-pulse rounded-lg bg-muted" />
            ) : events.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sem eventos ainda.</p>
            ) : (
              <ol className="relative space-y-3 border-l pl-5">
                {events.map((e, i) => (
                  <li key={i} className="text-sm">
                    <span className={cn("absolute -left-[5px] mt-1.5 size-2.5 rounded-full ring-2 ring-background", e.icon === "contact" ? "bg-success" : "bg-primary")} />
                    <p>{e.text}</p>
                    <time className="text-xs text-muted-foreground" dateTime={e.at}>
                      {fmt(e.at)}
                    </time>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>

        <footer className="flex items-center justify-between border-t bg-card px-6 py-4">
          <p className="text-xs text-muted-foreground">Salvo em {fmt(lead.found_at)}</p>
          {confirmDelete ? (
            <span className="flex items-center gap-2 text-sm">
              Excluir lead?
              <Button variant="destructive" size="sm" onClick={remove} disabled={pending}>
                Excluir
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(false)}>
                Não
              </Button>
            </span>
          ) : (
            <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => setConfirmDelete(true)}>
              <Trash2 /> Excluir lead
            </Button>
          )}
        </footer>
      </aside>
    </div>
  );
}
