"use client";

import { useState } from "react";
import { Download, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/controls";
import { DEFAULT_COLUMNS, REPORT_COLUMNS, type ReportColumnKey } from "@/lib/reports";

export function ExportPanel({ period, disabled }: { period: string; disabled: boolean }) {
  const [cols, setCols] = useState<ReportColumnKey[]>(DEFAULT_COLUMNS);
  const toggle = (k: ReportColumnKey) => setCols((c) => (c.includes(k) ? c.filter((x) => x !== k) : [...c, k]));
  const href = (formato: "xlsx" | "csv") =>
    `/api/relatorios/export?${new URLSearchParams({ formato, periodo: period, colunas: REPORT_COLUMNS.filter((c) => cols.includes(c.key)).map((c) => c.key).join(",") })}`;
  const none = cols.length === 0;

  return (
    <div className="space-y-4">
      <fieldset className="grid grid-cols-2 gap-2.5 sm:grid-cols-3" disabled={disabled}>
        <legend className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Colunas</legend>
        {REPORT_COLUMNS.map((c) => (
          <Checkbox key={c.key} label={c.label} checked={cols.includes(c.key)} onChange={() => toggle(c.key)} />
        ))}
      </fieldset>
      <div className="flex flex-wrap gap-2">
        {disabled || none ? (
          <>
            <Button disabled>
              <FileSpreadsheet /> Baixar Excel
            </Button>
            <Button variant="outline" disabled>
              <Download /> Baixar CSV
            </Button>
          </>
        ) : (
          <>
            <Button asChild>
              <a href={href("xlsx")} download>
                <FileSpreadsheet /> Baixar Excel
              </a>
            </Button>
            <Button asChild variant="outline">
              <a href={href("csv")} download>
                <Download /> Baixar CSV
              </a>
            </Button>
          </>
        )}
        {none && <p className="self-center text-xs text-destructive">Escolha ao menos uma coluna.</p>}
      </div>
    </div>
  );
}
