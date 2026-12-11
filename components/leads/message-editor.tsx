"use client";

import { useRef } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/controls";
import { DEFAULT_MESSAGE, MESSAGE_VARIABLES } from "@/lib/leads/shared";

type Props = { value: string; onChange: (v: string) => void; preview: string | null };

export function MessageEditor({ value, onChange, preview }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);

  function insert(variable: string) {
    const token = `{{${variable}}}`;
    const el = ref.current;
    if (!el) return onChange(value + token);
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const next = value.slice(0, start) + token + value.slice(end);
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  }

  return (
    <div className="space-y-3">
      <Textarea
        ref={ref}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={1000}
        rows={4}
        aria-label="Mensagem de prospecção"
      />
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-muted-foreground">Inserir:</span>
        {MESSAGE_VARIABLES.map((v) => (
          <button
            key={v.key}
            type="button"
            onClick={() => insert(v.key)}
            className="rounded-md border bg-card px-2 py-0.5 font-mono text-[11px] text-primary transition-colors hover:border-primary/40 hover:bg-accent"
            title={v.label}
          >
            {`{{${v.key}}}`}
          </button>
        ))}
        <Button type="button" variant="ghost" size="sm" className="ml-auto" onClick={() => onChange(DEFAULT_MESSAGE)} disabled={value === DEFAULT_MESSAGE}>
          <RotateCcw /> Padrão
        </Button>
      </div>
      {preview && (
        <div className="rounded-lg bg-[#E7FFDB] p-3 text-sm text-[#111B21] shadow-sm dark:bg-[#005C4B] dark:text-[#E9EDEF]">
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide opacity-60">Prévia</p>
          <p className="whitespace-pre-wrap">{preview}</p>
        </div>
      )}
    </div>
  );
}
