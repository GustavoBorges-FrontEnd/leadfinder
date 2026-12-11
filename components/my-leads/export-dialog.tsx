"use client";

import { useEffect, useState } from "react";
import { Download, FileSpreadsheet, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/controls";
import { DEFAULT_LEAD_EXPORT, LEAD_EXPORT_COLUMNS, type LeadExportKey, type LeadFilters } from "@/lib/leads/crm";
import { cn } from "@/lib/utils";

type Scope = "selecionados" | "filtrados" | "todos";

export function LeadsExportDialog({
  open,
  onClose,
  filters,
  selectedIds,
  total,
  fullCrm,
}: {
  open: boolean;
  onClose: () => void;
  filters: LeadFilters;
  selectedIds: string[];
  total: number;
  fullCrm: boolean;
}) {
  const hasFilters = Boolean(filters.q || filters.status || filters.segmento || filters.cidade);
  const [scope, setScope] = useState<Scope>(selectedIds.length ? "selecionados" : hasFilters ? "filtrados" : "todos");
  const [cols, setCols] = useState<LeadExportKey[]>(DEFAULT_LEAD_EXPORT);

  useEffect(() => {
    if (open) setScope(selectedIds.length ? "selecionados" : hasFilters ? "filtrados" : "todos");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const allColumns: { key: LeadExportKey; label: string }[] = [
    ...LEAD_EXPORT_COLUMNS.slice(0, 2).map((c) => ({ key: c.key as LeadExportKey, label: c.label })),
    { key: "whatsapp" as const, label: "Link do WhatsApp" },
    { key: "mensagem" as const, label: "Mensagem pronta" },
    ...LEAD_EXPORT_COLUMNS.slice(2).map((c) => ({ key: c.key as LeadExportKey, label: c.label })),
    ...(fullCrm ? [{ key: "observacoes" as const, label: "Observações" }] : []),
  ];
  const toggle = (k: LeadExportKey) => setCols((c) => (c.includes(k) ? c.filter((x) => x !== k) : [...c, k]));

  const href = (formato: "xlsx" | "csv") => {
    const sp = new URLSearchParams({ formato, escopo: scope, colunas: allColumns.filter((c) => cols.includes(c.key)).map((c) => c.key).join(",") });
    if (scope === "selecionados") sp.set("ids", selectedIds.join(","));
    if (scope === "filtrados") for (const [k, v] of Object.entries(filters)) if (v && k !== "ordem") sp.set(k, v);
    sp.set("ordem", filters.ordem);
    return `/api/leads/export?${sp}`;
  };

  const scopes: { value: Scope; label: string; hint: string; disabled?: boolean }[] = [
    { value: "selecionados", label: "Selecionados", hint: `${selectedIds.length} lead(s)`, disabled: selectedIds.length === 0 },
    { value: "filtrados", label: "Filtrados", hint: hasFilters ? `${total} lead(s) com os filtros atuais` : "Nenhum filtro aplicado", disabled: !hasFilters },
    { value: "todos", label: "Todos", hint: "Toda a sua base" },
  ];
  const disabled = cols.length === 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="export-title">
      <div className="absolute inset-0 bg-navy-950/50 backdrop-blur-sm" onClick={onClose} aria-hidden />
      <div className="relative w-full max-w-lg space-y-5 rounded-2xl border bg-card p-6 shadow-2xl animate-in fade-in zoom-in-95">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="export-title" className="text-lg font-bold">Exportar leads</h2>
            <p className="text-sm text-muted-foreground">Planilha com os dados de cada lead, link do WhatsApp e mensagem pronta.</p>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Fechar">
            <X />
          </Button>
        </div>

        <fieldset className="grid gap-2 sm:grid-cols-3">
          <legend className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Quais leads</legend>
          {scopes.map((s) => (
            <label
              key={s.value}
              className={cn(
                "cursor-pointer rounded-lg border p-3 text-sm transition-colors has-[:checked]:border-primary has-[:checked]:bg-accent",
                s.disabled && "cursor-not-allowed opacity-50",
              )}
            >
              <input type="radio" name="scope" value={s.value} checked={scope === s.value} disabled={s.disabled} onChange={() => setScope(s.value)} className="sr-only" />
              <span className="block font-semibold">{s.label}</span>
              <span className="block text-xs text-muted-foreground">{s.hint}</span>
            </label>
          ))}
        </fieldset>

        <fieldset className="grid grid-cols-2 gap-2.5">
          <legend className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Colunas</legend>
          {allColumns.map((c) => (
            <Checkbox key={c.key} label={c.label} checked={cols.includes(c.key)} onChange={() => toggle(c.key)} />
          ))}
        </fieldset>

        <p className="rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">
          Empresas do OpenStreetMap saem com nome, telefone, endereço, link do WhatsApp e mensagem pronta (usa o seu modelo mais recente).
          Para empresas do Google, só o link do mapa: os termos do Google proíbem exportar nome e telefone.
        </p>

        <div className="flex flex-wrap justify-end gap-2">
          {disabled ? (
            <Button disabled>
              <FileSpreadsheet /> Baixar Excel
            </Button>
          ) : (
            <>
              <Button asChild variant="outline">
                <a href={href("csv")} download onClick={onClose}>
                  <Download /> CSV
                </a>
              </Button>
              <Button asChild>
                <a href={href("xlsx")} download onClick={onClose}>
                  <FileSpreadsheet /> Baixar Excel
                </a>
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
