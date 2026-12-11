"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowDownUp, ChevronLeft, ChevronRight, Download, Loader2, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { Select } from "@/components/ui/controls";
import { LeadDrawer } from "@/components/my-leads/lead-drawer";
import { LeadsExportDialog } from "@/components/my-leads/export-dialog";
import { useGoogleBasic, type GoogleBasic } from "@/components/my-leads/google-data";
import { mapsLinkFromPlaceId } from "@/lib/leads/crm";
import { deleteLeadsAction, updateStatusAction } from "@/app/(app)/meus-leads/actions";
import { SORTS, STATUS_TONE, type LeadFilters, type LeadRow } from "@/lib/leads/crm";
import { LEAD_STATUSES } from "@/types";
import { cn, numberFormat } from "@/lib/utils";

type Props = {
  rows: LeadRow[];
  total: number;
  page: number;
  pageSize: number;
  filters: LeadFilters;
  segments: string[];
  cities: string[];
  statusCounts: Record<string, number>;
  templates: { id: string; name: string; body: string }[];
  optedOutPhones: string[];
  fullCrm: boolean;
  planName: string;
  waMode: "app" | "web";
};

const fmtDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: "America/Sao_Paulo" }) : "—";

export function LeadsTable(props: Props) {
  const { rows, total, page, pageSize, filters, segments, cities, statusCounts } = props;
  const router = useRouter();
  const pathname = usePathname();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [openId, setOpenId] = useState<string | null>(null);
  const [q, setQ] = useState(filters.q);
  const [pageNameFilter, setPageNameFilter] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  // Só leads do Google consultam a API; os do OpenStreetMap já têm os dados guardados.
  const google = useGoogleBasic(rows.filter((r) => r.source === "google_places").map((r) => r.id));
  const basicOf = (r: LeadRow): { status: "ok"; data: GoogleBasic } | { status: "missing" } | undefined =>
    r.source === "google_places"
      ? google.get(r.id)
      : {
          status: "ok",
          data: {
            name: r.name ?? r.label ?? "Lead",
            category: r.category,
            address: r.address,
            neighborhood: r.neighborhood,
            city: r.city,
            state: r.state,
            mapsUrl: mapsLinkFromPlaceId(r.place_id) || null,
            closed: false,
          },
        };
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const allTotal = Object.values(statusCounts).reduce((a, b) => a + b, 0);

  const nameOf = (r: LeadRow) => {
    const g = basicOf(r);
    return g?.status === "ok" ? g.data.name : null;
  };

  // Filtro pelo nome do Google: só na página atual, porque o nome não fica no banco.
  const visibleRows = useMemo(() => {
    const t = pageNameFilter.trim().toLowerCase();
    if (!t) return rows;
    return rows.filter((r) => (nameOf(r) ?? r.label ?? "").toLowerCase().includes(t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, pageNameFilter, google.loading]);

  function go(next: Partial<LeadFilters & { pagina: number }>) {
    const merged = { ...filters, pagina: 1, ...next };
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(merged)) if (v && !(k === "ordem" && v === "recentes") && !(k === "pagina" && v === 1)) sp.set(k, String(v));
    setSelected(new Set());
    router.push(sp.toString() ? `${pathname}?${sp}` : pathname, { scroll: false });
  }

  const allOnPage = visibleRows.length > 0 && visibleRows.every((r) => selected.has(r.id));
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  function bulkStatus(status: string) {
    if (!status) return;
    const ids = [...selected];
    startTransition(async () => {
      const r = await updateStatusAction(ids, status);
      if (!r.ok) return void toast.error(r.error);
      toast.success(`Status alterado em ${ids.length} lead${ids.length > 1 ? "s" : ""}.`);
      setSelected(new Set());
      router.refresh();
    });
  }

  function bulkDelete() {
    const ids = [...selected];
    startTransition(async () => {
      const r = await deleteLeadsAction(ids);
      if (!r.ok) return void toast.error(r.error);
      toast.success(`${r.deleted} lead${r.deleted === 1 ? "" : "s"} excluído${r.deleted === 1 ? "" : "s"}.`);
      setSelected(new Set());
      setConfirmDelete(false);
      router.refresh();
    });
  }

  function changeOne(id: string, status: string) {
    startTransition(async () => {
      const r = await updateStatusAction([id], status);
      if (!r.ok) return void toast.error(r.error);
      router.refresh();
    });
  }

  const openRow = rows.find((r) => r.id === openId) ?? null;

  return (
    <div className="space-y-4">
      {/* Abas de status */}
      <nav className="flex gap-1 overflow-x-auto pb-1" aria-label="Filtrar por status">
        {[{ value: "", label: "Todos" }, ...LEAD_STATUSES].map((s) => {
          const n = s.value ? statusCounts[s.value] ?? 0 : allTotal;
          const active = filters.status === s.value;
          return (
            <button
              key={s.value || "all"}
              type="button"
              onClick={() => go({ status: s.value })}
              aria-current={active ? "true" : undefined}
              className={cn(
                "flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
                active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {s.label}
              <span className={cn("rounded-full px-1.5 text-xs tabular-nums", active ? "bg-white/20" : "bg-muted")}>{numberFormat.format(n)}</span>
            </button>
          );
        })}
      </nav>

      {/* Filtros */}
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-3 lg:flex-row lg:items-center">
        <form
          className="relative flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            go({ q });
          }}
        >
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por identificação, contato, segmento ou cidade" className="pl-9" aria-label="Buscar" maxLength={80} />
        </form>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:flex">
          <Select aria-label="Segmento" value={filters.segmento} onChange={(e) => go({ segmento: e.target.value })} className="lg:w-44">
            <option value="">Todos os segmentos</option>
            {segments.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
          <Select aria-label="Cidade" value={filters.cidade} onChange={(e) => go({ cidade: e.target.value })} className="lg:w-40">
            <option value="">Todas as cidades</option>
            {cities.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
          <div className="col-span-2 sm:col-span-1">
            <Select aria-label="Ordenar" value={filters.ordem} onChange={(e) => go({ ordem: e.target.value })} className="lg:w-48">
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </Select>
          </div>
        </div>
        {(filters.q || filters.segmento || filters.cidade || filters.status) && (
          <Button variant="ghost" size="sm" onClick={() => { setQ(""); go({ q: "", segmento: "", cidade: "", status: "" }); }}>
            <X /> Limpar
          </Button>
        )}
      </div>

      {/* Barra de ações */}
      <div className="flex min-h-10 flex-wrap items-center gap-2">
        {selected.size > 0 ? (
          <>
            <span className="text-sm font-medium">{selected.size} selecionado{selected.size > 1 ? "s" : ""}</span>
            <Select aria-label="Mudar status dos selecionados" value="" onChange={(e) => bulkStatus(e.target.value)} disabled={pending} className="h-9 w-52">
              <option value="">Mudar status para…</option>
              {LEAD_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </Select>
            <Button variant="outline" size="sm" onClick={() => setExportOpen(true)}>
              <Download /> Exportar selecionados
            </Button>
            {confirmDelete ? (
              <span className="flex items-center gap-2 text-sm">
                Excluir {selected.size}?
                <Button variant="destructive" size="sm" onClick={bulkDelete} disabled={pending}>
                  {pending && <Loader2 className="animate-spin" />} Excluir
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(false)}>
                  Não
                </Button>
              </span>
            ) : (
              <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => setConfirmDelete(true)}>
                <Trash2 /> Excluir
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
              Limpar seleção
            </Button>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground tabular-nums">
              {numberFormat.format(total)} lead{total === 1 ? "" : "s"}
              {google.loading && <span className="ml-2 inline-flex items-center gap-1"><Loader2 className="size-3.5 animate-spin" /> carregando dados do Google…</span>}
            </p>
            <div className="ml-auto flex items-center gap-2">
              <Input value={pageNameFilter} onChange={(e) => setPageNameFilter(e.target.value)} placeholder="Filtrar nomes nesta página" className="h-9 w-56" aria-label="Filtrar nomes nesta página" />
              <Button variant="outline" size="sm" onClick={() => setExportOpen(true)}>
                <Download /> Exportar
              </Button>
            </div>
          </>
        )}
      </div>

      {google.error && <Alert variant="warning">{google.error}</Alert>}

      {/* Tabela */}
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full min-w-[880px] text-sm">
          <thead>
            <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
              <th className="w-10 px-4 py-3">
                <input
                  type="checkbox"
                  className="size-4 rounded accent-[hsl(var(--primary))]"
                  checked={allOnPage}
                  onChange={(e) => setSelected(e.target.checked ? new Set([...selected, ...visibleRows.map((r) => r.id)]) : new Set([...selected].filter((id) => !visibleRows.some((r) => r.id === id))))}
                  aria-label="Selecionar todos desta página"
                />
              </th>
              <th className="px-2 py-3 font-medium">Empresa</th>
              <th className="px-2 py-3 font-medium">
                <button type="button" className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => go({ ordem: "segmento" })}>Segmento <ArrowDownUp className="size-3" /></button>
              </th>
              <th className="px-2 py-3 font-medium">
                <button type="button" className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => go({ ordem: "cidade" })}>Região <ArrowDownUp className="size-3" /></button>
              </th>
              <th className="px-2 py-3 font-medium">
                <button type="button" className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => go({ ordem: "status" })}>Status <ArrowDownUp className="size-3" /></button>
              </th>
              <th className="px-2 py-3 font-medium">
                <button type="button" className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => go({ ordem: "contato" })}>Último contato <ArrowDownUp className="size-3" /></button>
              </th>
              <th className="px-2 py-3 font-medium">
                <button type="button" className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => go({ ordem: filters.ordem === "recentes" ? "antigos" : "recentes" })}>Salvo em <ArrowDownUp className="size-3" /></button>
              </th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {visibleRows.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-12 text-center text-muted-foreground">
                  Nenhum lead encontrado com esses filtros.
                </td>
              </tr>
            )}
            {visibleRows.map((r) => {
              const g = basicOf(r);
              return (
                <tr key={r.id} className={cn("border-b last:border-0 transition-colors hover:bg-muted/30", selected.has(r.id) && "bg-accent/50")}>
                  <td className="px-4 py-3">
                    <input type="checkbox" className="size-4 rounded accent-[hsl(var(--primary))]" checked={selected.has(r.id)} onChange={() => toggle(r.id)} aria-label="Selecionar lead" />
                  </td>
                  <td className="max-w-[280px] px-2 py-3">
                    <button type="button" onClick={() => setOpenId(r.id)} className="block w-full text-left">
                      {g?.status === "ok" ? (
                        <>
                          <span className="block truncate font-semibold hover:text-primary">{g.data.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {r.label ? `${r.label} · ` : ""}
                            {g.data.category ?? ""}
                            {g.data.closed && " · Fechada"}
                          </span>
                        </>
                      ) : g?.status === "missing" ? (
                        <>
                          <span className="block truncate font-semibold">{r.label || "Empresa não encontrada no Google"}</span>
                          <span className="block text-xs text-muted-foreground">Dados indisponíveis</span>
                        </>
                      ) : google.error ? (
                        <span className="block truncate font-semibold">{r.label || "Ver detalhes"}</span>
                      ) : (
                        <span className="block space-y-1.5">
                          <span className="block h-3.5 w-40 animate-pulse rounded bg-muted" />
                          <span className="block h-3 w-24 animate-pulse rounded bg-muted" />
                        </span>
                      )}
                    </button>
                  </td>
                  <td className="px-2 py-3">{r.segment ?? "—"}</td>
                  <td className="px-2 py-3">
                    {[g?.status === "ok" ? g.data.neighborhood ?? r.neighborhood : r.neighborhood, r.city].filter(Boolean).join(", ") || "—"}
                  </td>
                  <td className="px-2 py-3">
                    <label className="sr-only" htmlFor={`st-${r.id}`}>Status</label>
                    <select
                      id={`st-${r.id}`}
                      value={r.status}
                      disabled={pending}
                      onChange={(e) => changeOne(r.id, e.target.value)}
                      className={cn(
                        "h-8 cursor-pointer appearance-none rounded-md border-0 px-2 pr-6 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
                        { signal: "bg-signal/10 text-signal", warning: "bg-warning/10 text-warning", primary: "bg-primary/10 text-primary", success: "bg-success/10 text-success", default: "bg-muted text-muted-foreground" }[STATUS_TONE[r.status]],
                      )}
                    >
                      {LEAD_STATUSES.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-2 py-3 tabular-nums text-muted-foreground">{fmtDate(r.last_contact_at)}</td>
                  <td className="px-2 py-3 tabular-nums text-muted-foreground">{fmtDate(r.found_at)}</td>
                  <td className="px-4 py-3 text-right">
                    <Button variant="ghost" size="sm" onClick={() => setOpenId(r.id)}>
                      Abrir
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <nav className="flex items-center justify-between" aria-label="Paginação">
          <p className="text-sm tabular-nums text-muted-foreground">
            {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} de {numberFormat.format(total)}
          </p>
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon" disabled={page <= 1} onClick={() => go({ pagina: page - 1 })} aria-label="Página anterior">
              <ChevronLeft />
            </Button>
            <span className="px-2 text-sm tabular-nums">
              {page} / {totalPages}
            </span>
            <Button variant="outline" size="icon" disabled={page >= totalPages} onClick={() => go({ pagina: page + 1 })} aria-label="Próxima página">
              <ChevronRight />
            </Button>
          </div>
        </nav>
      )}

      <p className="text-right text-[11px] text-muted-foreground">
        Leads do Google: nome e endereço são consultados a cada exibição e não ficam salvos. Leads do OpenStreetMap: dados © colaboradores do OpenStreetMap. <Link href="/encontrar-leads" className="text-primary hover:underline">Encontrar mais leads</Link>
      </p>

      {openRow && (
        <LeadDrawer
          lead={openRow}
          basic={basicOf(openRow)}
          templates={props.templates}
          optedOutPhones={props.optedOutPhones}
          fullCrm={props.fullCrm}
          planName={props.planName}
          waMode={props.waMode}
          onClose={() => setOpenId(null)}
          onChanged={() => router.refresh()}
        />
      )}

      <LeadsExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        filters={filters}
        selectedIds={[...selected]}
        total={total}
        fullCrm={props.fullCrm}
      />
    </div>
  );
}

