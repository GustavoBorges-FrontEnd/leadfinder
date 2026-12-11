"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { FileSpreadsheet, BookmarkPlus, ChevronLeft, ChevronRight, Loader2, MessageSquareText, Radar, Search, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Progress, Select, Checkbox } from "@/components/ui/controls";
import { SearchForm, initialFormValues, type SearchFormValues } from "@/components/leads/search-form";
import { ResultsMap } from "@/components/leads/results-map";
import { ResultsMapOsm } from "@/components/leads/results-map-osm";
import { ResultCard } from "@/components/leads/result-card";
import { MessageEditor } from "@/components/leads/message-editor";
import { logContactAction, markDoNotContactAction, undoDoNotContactAction } from "@/app/(app)/encontrar-leads/actions";
import { saveLeadsAction } from "@/app/(app)/meus-leads/actions";
import {
  DEFAULT_MESSAGE,
  SEGMENTS,
  digitsOnly,
  phoneKind,
  renderMessage,
  type PlaceResult,
  type SearchResponse,
} from "@/lib/leads/shared";
import { numberFormat } from "@/lib/utils";

const PAGE_SIZE = 10;
const MESSAGE_KEY = "leadfinder:message";

type Props = {
  plan: { name: string; limit: number; advancedFilters: boolean };
  initialUsed: number;
  optedOutPhones: string[];
  mapsKey: string;
  maxPages: number; // 1 a 3 — a Places API entrega no máximo 3 páginas de 20
  templates: { id: string; name: string; body: string }[];
  savedPlaceIds: string[];
  waMode: "app" | "web";
  provider: "osm" | "google";
};

type Status = "idle" | "searching" | "done" | "error";
type SortKey = "relevancia" | "nota" | "avaliacoes" | "distancia" | "nome";

function toPayload(v: SearchFormValues) {
  const n = (s: string) => (s.trim() === "" ? null : Number(s));
  return {
    action: "start" as const,
    segment: v.segment,
    customSegment: v.customSegment,
    country: v.country,
    state: v.state,
    city: v.city,
    neighborhood: v.neighborhood,
    radiusKm: n(v.radiusKm),
    filters: {
      ...v.filters,
      minReviews: n(v.filters.minReviews),
      maxReviews: n(v.filters.maxReviews),
      minRating: n(v.filters.minRating),
    },
  };
}

async function post(body: unknown, signal: AbortSignal): Promise<SearchResponse> {
  const res = await fetch("/api/places/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  const data = await res.json().catch(() => ({ error: "Resposta inválida do servidor." }));
  if (!res.ok) throw new Error(data.error ?? "Erro ao pesquisar.");
  return data as SearchResponse;
}

export function LeadSearch({ plan, initialUsed, optedOutPhones, mapsKey, maxPages, templates, savedPlaceIds, waMode, provider }: Props) {
  // No OpenStreetMap poucas empresas têm telefone: o filtro "Com telefone" começa desmarcado.
  const [form, setForm] = useState<SearchFormValues>(() =>
    provider === "osm" ? { ...initialFormValues, filters: { ...initialFormValues.filters, withPhone: false } } : initialFormValues,
  );
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState("");
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [fetchedTotal, setFetchedTotal] = useState(0);
  const [segmentLabel, setSegmentLabel] = useState("");
  const [used, setUsed] = useState(initialUsed);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [optedOut, setOptedOut] = useState(() => new Set(optedOutPhones));
  const [contacted, setContacted] = useState(() => new Set<string>());
  const [checked, setChecked] = useState(() => new Set<string>());
  const [saved, setSaved] = useState(() => new Set(savedPlaceIds));
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState(templates[0]?.body ?? DEFAULT_MESSAGE);
  const [templateId, setTemplateId] = useState<string | null>(templates[0]?.id ?? null);
  const [searchId, setSearchId] = useState<string | null>(null);
  const [showEditor, setShowEditor] = useState(false);
  // Filtros dos resultados (aplicados no navegador sobre o que já foi encontrado)
  const [nameFilter, setNameFilter] = useState("");
  const [sort, setSort] = useState<SortKey>("relevancia");
  const [onlyMobile, setOnlyMobile] = useState(false);
  const [page, setPage] = useState(1);
  const abortRef = useRef<AbortController | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [, startTransition] = useTransition();

  // Mensagem salva neste navegador.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(MESSAGE_KEY);
      if (saved && templates.length === 0) setMessage(saved);
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(MESSAGE_KEY, message);
    } catch {}
  }, [message]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const limitReached = used >= plan.limit;

  async function runSearch() {
    if (form.city.trim().length < 2) {
      setError("Informe a cidade.");
      return;
    }
    if (form.segment === "outro" && !form.customSegment.trim()) {
      setError("Descreva o segmento que deseja pesquisar.");
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setStatus("searching");
    setError(null);
    setResults([]);
    setFetchedTotal(0);
    setSelectedId(null);
    setSearchId(null);
    setChecked(new Set());
    setPage(1);
    setProgress(8);
    setProgressLabel(provider === "osm" ? "Consultando o OpenStreetMap…" : "Consultando o Google Places…");
    setSegmentLabel(
      form.segment === "outro" ? form.customSegment.trim() : SEGMENTS.find((s) => s.value === form.segment)?.label ?? "",
    );

    const seen = new Set<string>();
    const add = (places: PlaceResult[]) => {
      const fresh = places.filter((p) => !seen.has(p.id) && seen.add(p.id));
      setResults((prev) => [...prev, ...fresh]);
      return fresh.length;
    };

    try {
      let res = await post(toPayload(form), controller.signal);
      setUsed(res.usage.used);
      setSearchId(res.searchId);
      add(res.places);
      setFetchedTotal(res.fetched);

      let pageNum = 1;
      while (res.nextPageToken && pageNum < maxPages) {
        pageNum += 1;
        setProgress(Math.round(((pageNum - 1) / maxPages) * 100));
        setProgressLabel(`Buscando mais resultados (página ${pageNum} de ${maxPages})…`);
        // A API pode levar um instante para liberar o token da próxima página.
        await new Promise((r) => setTimeout(r, 1200));
        if (controller.signal.aborted) return;
        res = await post({ action: "next", searchId: res.searchId, pageToken: res.nextPageToken, page: pageNum }, controller.signal);
        add(res.places);
        setFetchedTotal((t) => t + res.fetched);
      }

      setProgress(100);
      setStatus("done");
      setProgressLabel("");
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
      const msg = (err as Error).message;
      setError(msg);
      setStatus(seen.size > 0 ? "done" : "error");
      toast.error(msg);
    }
  }

  function cancel() {
    abortRef.current?.abort();
    setStatus("done");
    setProgressLabel("");
    toast.info("Pesquisa interrompida. Os resultados já encontrados continuam na tela.");
  }

  const visible = useMemo(() => {
    const q = nameFilter.trim().toLowerCase();
    const list = results.filter((p) => {
      if (q && !p.name.toLowerCase().includes(q)) return false;
      if (onlyMobile && phoneKind(p.phoneIntl) !== "mobile") return false;
      return true;
    });
    const by: Record<SortKey, (a: PlaceResult, b: PlaceResult) => number> = {
      relevancia: () => 0,
      nota: (a, b) => (b.rating ?? 0) - (a.rating ?? 0),
      avaliacoes: (a, b) => (b.reviews ?? 0) - (a.reviews ?? 0),
      distancia: (a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity),
      nome: (a, b) => a.name.localeCompare(b.name, "pt-BR"),
    };
    return sort === "relevancia" ? list : [...list].sort(by[sort]);
  }, [results, nameFilter, onlyMobile, sort]);

  const totalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageItems = visible.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const mobileCount = useMemo(() => results.filter((p) => phoneKind(p.phoneIntl) === "mobile").length, [results]);
  const hasDistance = results.some((p) => p.distanceKm != null);

  // Ao clicar num marcador, abre a página da lista onde o lead está e rola até ele.
  const selectFromMap = useCallback(
    (id: string) => {
      setSelectedId(id);
      const idx = visible.findIndex((p) => p.id === id);
      if (idx >= 0) {
        setPage(Math.floor(idx / PAGE_SIZE) + 1);
        requestAnimationFrame(() => document.getElementById(`lead-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }));
      }
    },
    [visible],
  );

  function copyMessage(p: PlaceResult) {
    navigator.clipboard
      .writeText(renderMessage(message, p, segmentLabel))
      .then(() => toast.success("Mensagem copiada."))
      .catch(() => toast.error("Não foi possível copiar."));
  }

  function optOut(p: PlaceResult) {
    if (!p.phoneIntl) return;
    const phone = digitsOnly(p.phoneIntl);
    startTransition(async () => {
      const r = await markDoNotContactAction(p.phoneIntl!);
      if (!r.ok) return void toast.error(r.error);
      setOptedOut((s) => new Set(s).add(phone));
      toast.success(`${p.name} marcado como “não contatar”.`);
    });
  }

  function undoOptOut(p: PlaceResult) {
    if (!p.phoneIntl) return;
    const phone = digitsOnly(p.phoneIntl);
    startTransition(async () => {
      const r = await undoDoNotContactAction(p.phoneIntl!);
      if (!r.ok) return void toast.error(r.error);
      setOptedOut((s) => {
        const n = new Set(s);
        n.delete(phone);
        return n;
      });
    });
  }

  const selectable = visible.filter((p) => !saved.has(p.id));
  const allChecked = selectable.length > 0 && selectable.every((p) => checked.has(p.id));

  function toggleAll(on: boolean) {
    setChecked(on ? new Set(selectable.map((p) => p.id)) : new Set());
  }

  /** Planilha com empresa, telefone, link do WhatsApp e mensagem pronta (só OpenStreetMap). */
  async function exportExcel() {
    const list = checked.size > 0 ? visible.filter((p) => checked.has(p.id)) : visible;
    if (list.length === 0) return;
    setExporting(true);
    try {
      const res = await fetch("/api/busca/exportar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          segment: segmentLabel,
          message,
          places: list.map((p) => ({
            id: p.id,
            name: p.name,
            category: p.category,
            address: p.address,
            neighborhood: p.neighborhood,
            city: p.city,
            state: p.state,
            phone: p.phone,
            phoneIntl: p.phoneIntl,
            website: p.website,
            mapsUrl: p.mapsUrl,
            distanceKm: p.distanceKm,
          })),
        }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error ?? "Não foi possível gerar a planilha.");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `leadfinder-${(segmentLabel || "empresas").toLowerCase().replace(/[^a-z0-9]+/gi, "-")}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(`Planilha com ${list.length} empresa${list.length === 1 ? "" : "s"} gerada.`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setExporting(false);
    }
  }

  async function saveChecked() {
    const ids = [...checked].filter((id) => !saved.has(id));
    if (ids.length === 0) return;
    setSaving(true);
    // OpenStreetMap: os dados da empresa vão junto (a licença permite guardar). Google: só o Place ID.
    const payload = results
      .filter((p) => ids.includes(p.id))
      .map((p) =>
        p.id.startsWith("osm:")
          ? { id: p.id, name: p.name, category: p.category, phone: p.phone, phoneIntl: p.phoneIntl, address: p.address, neighborhood: p.neighborhood, city: p.city, state: p.state, website: p.website, lat: p.lat, lng: p.lng }
          : { id: p.id },
      );
    const r = await saveLeadsAction(searchId, payload);
    setSaving(false);
    if (!r.ok) return void toast.error(r.error);
    setSaved((s) => new Set([...s, ...ids]));
    setChecked(new Set());
    toast.success(
      r.saved === 1 ? "1 lead salvo em Meus Leads." : `${r.saved} leads salvos em Meus Leads.`,
      r.duplicates ? { description: `${r.duplicates} já estavam salvos.` } : undefined,
    );
  }

  const preview = results[0] ? renderMessage(message, results[0], segmentLabel) : null;

  return (
    <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
      {/* Coluna de filtros */}
      <div className="space-y-4 lg:sticky lg:top-24 lg:self-start">
        <Card>
          <CardContent className="p-5">
            <div className="mb-5 flex items-center justify-between text-xs">
              <span className="font-medium text-muted-foreground">Plano {plan.name}</span>
              <span className="tabular-nums">
                <strong className={limitReached ? "text-destructive" : ""}>{used}</strong> / {plan.limit} pesquisas no mês
              </span>
            </div>
            <SearchForm
              values={form}
              onChange={setForm}
              onSubmit={runSearch}
              disabled={status === "searching"}
              advancedAllowed={plan.advancedFilters}
              showRatings={provider === "google"}
              limitReached={limitReached}
              planName={plan.name}
            />
          </CardContent>
        </Card>
      </div>

      {/* Resultados */}
      <div className="min-w-0 space-y-4">
        {status === "searching" && (
          <Card className="animate-fade-up">
            <CardContent className="space-y-3 p-5">
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="flex items-center gap-2 font-medium">
                  <Loader2 className="size-4 animate-spin text-primary" /> {progressLabel}
                </span>
                <Button variant="ghost" size="sm" onClick={cancel}>
                  <X /> Parar
                </Button>
              </div>
              <Progress value={progress} />
              <p className="text-xs text-muted-foreground tabular-nums">{numberFormat.format(results.length)} empresas encontradas até agora</p>
            </CardContent>
          </Card>
        )}

        {error && status !== "searching" && <Alert variant="error">{error}</Alert>}

        {status === "idle" && (
          <Card className="relative overflow-hidden">
            <div className="absolute inset-0 bg-map-grid-muted opacity-60 [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]" />
            <CardContent className="relative flex flex-col items-center gap-3 px-6 py-20 text-center">
              <div className="flex size-14 items-center justify-center rounded-2xl bg-accent text-primary">
                <Radar className="size-7" />
              </div>
              <h2 className="text-lg font-semibold">Escolha um segmento e uma cidade</h2>
              <p className="max-w-md text-sm text-muted-foreground">
                Os estabelecimentos aparecem aqui e no mapa, cada um com um botão que abre o WhatsApp com a sua
                mensagem já preenchida. Você revisa e envia.
              </p>
            </CardContent>
          </Card>
        )}

        {(status === "done" || (status === "searching" && results.length > 0) || (status === "error" && results.length > 0)) && (
          <>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="font-display text-2xl font-bold tabular-nums">
                  {numberFormat.format(results.length)} <span className="text-base font-medium text-muted-foreground">empresas</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {segmentLabel} · {numberFormat.format(mobileCount)} com celular · {numberFormat.format(fetchedTotal)} retornadas pelo {provider === "osm" ? "OpenStreetMap" : "Google"} antes dos filtros
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => setShowEditor((s) => !s)}>
                <MessageSquareText /> {showEditor ? "Fechar mensagem" : "Editar mensagem"}
              </Button>
            </div>

            {provider === "osm" && status === "done" && results.length > 0 && !results.some((p) => p.phone) && (
              <Alert variant="info" title="Nenhuma destas empresas tem telefone no OpenStreetMap">
                Você ainda pode salvá-las em Meus Leads, abrir no mapa e anotar o telefone (ou o WhatsApp) quando conseguir — o botão de WhatsApp passa a usar o número que você informar.
              </Alert>
            )}

            {showEditor && (
              <Card className="animate-fade-up">
                <CardHeader className="pb-3">
                  <CardTitle>Mensagem do WhatsApp</CardTitle>
                  <CardDescription>Escolha um modelo e ajuste se quiser. As variáveis são trocadas pelos dados de cada empresa.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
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
                      <option value="">Mensagem avulsa</option>
                    </Select>
                  )}
                  <MessageEditor value={message} onChange={setMessage} preview={preview} />
                  <p className="text-xs text-muted-foreground">
                    Alterações aqui valem só para esta pesquisa. Para salvar de vez, use a página{" "}
                    <Link href="/mensagens" className="font-medium text-primary hover:underline">Modelos de mensagem</Link>.
                  </p>
                </CardContent>
              </Card>
            )}

            <div className="h-[300px] lg:h-[360px]">
              {provider === "osm" ? (
                <ResultsMapOsm places={visible} selectedId={selectedId} onSelect={selectFromMap} />
              ) : (
                <ResultsMap apiKey={mapsKey} places={visible} selectedId={selectedId} onSelect={selectFromMap} />
              )}
            </div>

            {/* Filtros dos resultados */}
            <div className="flex flex-col gap-3 rounded-xl border bg-card p-3 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Filtrar por nome"
                  className="pl-9"
                  value={nameFilter}
                  onChange={(e) => {
                    setNameFilter(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
              <Checkbox
                label="Só celulares"
                checked={onlyMobile}
                onChange={(e) => {
                  setOnlyMobile(e.target.checked);
                  setPage(1);
                }}
              />
              <div className="sm:w-48">
                <Select aria-label="Ordenar" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
                  <option value="relevancia">Relevância</option>
                  <option value="nota">Maior nota</option>
                  <option value="avaliacoes">Mais avaliações</option>
                  {hasDistance && <option value="distancia">Mais próximos</option>}
                  <option value="nome">Nome (A–Z)</option>
                </Select>
              </div>
            </div>

            {/* Seleção e salvamento */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2.5 text-sm">
                <input
                  type="checkbox"
                  className="size-4 rounded border-input accent-[hsl(var(--primary))]"
                  checked={allChecked}
                  disabled={selectable.length === 0}
                  onChange={(e) => toggleAll(e.target.checked)}
                />
                Selecionar todos ({selectable.length})
              </label>
              <div className="flex flex-wrap gap-2">
              {provider === "osm" && (
                <Button size="sm" variant="outline" onClick={exportExcel} disabled={exporting || visible.length === 0}>
                  {exporting ? <Loader2 className="animate-spin" /> : <FileSpreadsheet />}
                  Exportar Excel{checked.size > 0 ? ` (${checked.size})` : ` (${visible.length})`}
                </Button>
              )}
              <Button size="sm" onClick={saveChecked} disabled={checked.size === 0 || saving}>
                {saving ? <Loader2 className="animate-spin" /> : <BookmarkPlus />}
                Salvar em Meus Leads{checked.size > 0 ? ` (${checked.size})` : ""}
              </Button>
              </div>
            </div>

            <div ref={listRef} className="grid gap-3 xl:grid-cols-2">
              {pageItems.map((p) => (
                <div id={`lead-${p.id}`} key={p.id}>
                  <ResultCard
                    place={p}
                    message={renderMessage(message, p, segmentLabel)}
                    selected={selectedId === p.id}
                    optedOut={optedOut.has(digitsOnly(p.phoneIntl))}
                    contacted={contacted.has(p.id)}
                    checked={checked.has(p.id)}
                    saved={saved.has(p.id)}
                    waMode={waMode}
                    onCheck={(on) =>
                      setChecked((s) => {
                        const n = new Set(s);
                        if (on) n.add(p.id);
                        else n.delete(p.id);
                        return n;
                      })
                    }
                    onSelect={() => setSelectedId(p.id)}
                    onCopy={() => copyMessage(p)}
                    onOptOut={() => optOut(p)}
                    onUndoOptOut={() => undoOptOut(p)}
                    onContact={() => {
                      if (!contacted.has(p.id)) void logContactAction(searchId, templateId);
                      setContacted((s) => new Set(s).add(p.id));
                    }}
                  />
                </div>
              ))}
            </div>

            {visible.length === 0 && status !== "searching" && (
              <p className="rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">
                Nenhuma empresa corresponde aos filtros. Tente afrouxar os filtros ou ampliar a região.
              </p>
            )}

            {totalPages > 1 && (
              <nav className="flex items-center justify-between gap-3" aria-label="Paginação">
                <p className="text-sm text-muted-foreground tabular-nums">
                  {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, visible.length)} de {visible.length}
                </p>
                <div className="flex items-center gap-1">
                  <Button
                    variant="outline"
                    size="icon"
                    disabled={currentPage === 1}
                    onClick={() => {
                      setPage(currentPage - 1);
                      listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }}
                    aria-label="Página anterior"
                  >
                    <ChevronLeft />
                  </Button>
                  <span className="px-2 text-sm tabular-nums">
                    {currentPage} / {totalPages}
                  </span>
                  <Button
                    variant="outline"
                    size="icon"
                    disabled={currentPage === totalPages}
                    onClick={() => {
                      setPage(currentPage + 1);
                      listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }}
                    aria-label="Próxima página"
                  >
                    <ChevronRight />
                  </Button>
                </div>
              </nav>
            )}

            <p className="text-right text-[11px] text-muted-foreground">
              {provider === "osm" ? (
                <>
                  Dados de estabelecimentos ©{" "}
                  <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="underline">OpenStreetMap</a>{" "}
                  contributors. Faltou alguma empresa? Qualquer pessoa pode cadastrá-la no openstreetmap.org.
                </>
              ) : (
                "Dados de estabelecimentos fornecidos pelo Google Maps."
              )}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
