"use client";

import { useState } from "react";
import { Table2 } from "lucide-react";
import { cn, numberFormat } from "@/lib/utils";

/*
 * Gráficos leves, sem biblioteca: uma série cada, na cor primária (validada para contraste
 * no claro e no escuro). Barras finas (≤24px) com ponta arredondada, grade recessiva,
 * tooltip no hover e tabela alternativa para acessibilidade.
 */

export type Point = { label: string; value: number; hint?: string };

function niceMax(v: number) {
  if (v <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(v));
  const n = v / pow;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return step * pow;
}

function ChartFrame({
  title,
  subtitle,
  data,
  valueLabel,
  children,
}: {
  title: string;
  subtitle: string;
  data: Point[];
  valueLabel: string;
  children: React.ReactNode;
}) {
  const [table, setTable] = useState(false);
  const empty = data.every((d) => d.value === 0);
  return (
    <section className="flex min-w-0 flex-col rounded-xl border bg-card p-5">
      <header className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="font-sans text-[15px] font-semibold">{title}</h2>
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        </div>
        {!empty && (
          <button
            type="button"
            onClick={() => setTable((t) => !t)}
            className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-pressed={table}
          >
            <Table2 className="size-3.5" /> {table ? "Ver gráfico" : "Ver tabela"}
          </button>
        )}
      </header>
      {empty ? (
        <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">
          Sem dados no período.
        </div>
      ) : table ? (
        <div className="max-h-64 overflow-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-2 font-medium">Item</th>
                <th className="py-2 text-right font-medium">{valueLabel}</th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.label} className="border-b last:border-0">
                  <td className="py-1.5">{d.hint ?? d.label}</td>
                  <td className="py-1.5 text-right tabular-nums">{numberFormat.format(d.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        children
      )}
    </section>
  );
}

function YGrid({ max }: { max: number }) {
  return (
    <>
      {[1, 0.5, 0].map((f) => (
        <div key={f} className="absolute inset-x-0 flex items-center gap-2" style={{ bottom: `${f * 100}%`, transform: "translateY(50%)" }}>
          <span className="w-8 shrink-0 text-right text-[11px] tabular-nums text-muted-foreground">{numberFormat.format(Math.round(max * f))}</span>
          <span className="h-px flex-1 bg-border" />
        </div>
      ))}
    </>
  );
}

/** Colunas ao longo do tempo (uma série). */
export function ColumnChart({ title, subtitle, data, valueLabel }: { title: string; subtitle: string; data: Point[]; valueLabel: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(...data.map((d) => d.value), 0));
  const every = Math.max(1, Math.ceil(data.length / 6));

  return (
    <ChartFrame title={title} subtitle={subtitle} data={data} valueLabel={valueLabel}>
      <div className="relative h-48 pl-10" onMouseLeave={() => setHover(null)}>
        <div className="absolute inset-0">
          <YGrid max={max} />
        </div>
        <div className="relative flex h-full items-end gap-0.5">
          {data.map((d, i) => (
            <div key={d.label} className="group relative flex h-full flex-1 items-end justify-center" onMouseEnter={() => setHover(i)}>
              <div
                className={cn("w-full max-w-6 rounded-t bg-primary transition-opacity", hover != null && hover !== i && "opacity-40")}
                style={{ height: `${(d.value / max) * 100}%`, minHeight: d.value > 0 ? 2 : 0 }}
              />
              {hover === i && (
                <div className="pointer-events-none absolute bottom-full z-10 mb-2 whitespace-nowrap rounded-md border bg-card px-2.5 py-1.5 text-xs shadow-md">
                  <p className="font-medium">{d.hint ?? d.label}</p>
                  <p className="tabular-nums text-muted-foreground">
                    {numberFormat.format(d.value)} {valueLabel.toLowerCase()}
                  </p>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-2 flex gap-0.5 pl-10">
        {data.map((d, i) => (
          <span key={d.label} className="flex-1 text-center text-[11px] text-muted-foreground">
            {i % every === 0 || i === data.length - 1 ? d.label : ""}
          </span>
        ))}
      </div>
    </ChartFrame>
  );
}

/** Barras horizontais ranqueadas (segmentos, regiões). */
export function BarList({ title, subtitle, data, valueLabel }: { title: string; subtitle: string; data: Point[]; valueLabel: string }) {
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <ChartFrame title={title} subtitle={subtitle} data={data} valueLabel={valueLabel}>
      <ul className="space-y-3">
        {data.map((d) => (
          <li key={d.label} className="space-y-1" title={`${d.label}: ${numberFormat.format(d.value)} ${valueLabel.toLowerCase()}`}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="truncate">{d.label}</span>
              <span className="shrink-0 font-semibold tabular-nums">{numberFormat.format(d.value)}</span>
            </div>
            <div className="h-2 rounded-r bg-muted">
              <div className="h-full rounded-r bg-primary" style={{ width: `${(d.value / max) * 100}%`, minWidth: d.value > 0 ? 4 : 0 }} />
            </div>
          </li>
        ))}
      </ul>
    </ChartFrame>
  );
}

/** Linha ao longo do tempo (uma série), com crosshair e tooltip. */
export function LineChart({ title, subtitle, data, valueLabel }: { title: string; subtitle: string; data: Point[]; valueLabel: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(...data.map((d) => d.value), 0));
  const n = data.length;
  const x = (i: number) => (n <= 1 ? 50 : (i / (n - 1)) * 100);
  const y = (v: number) => 100 - (v / max) * 100;
  const path = data.map((d, i) => `${i === 0 ? "M" : "L"}${x(i)},${y(d.value)}`).join(" ");
  const area = `${path} L${x(n - 1)},100 L${x(0)},100 Z`;
  const last = data[n - 1];
  const every = Math.max(1, Math.ceil(n / 6));
  const active = Math.max(0, hover ?? n - 1);
  if (n === 0) return <ChartFrame title={title} subtitle={subtitle} data={data} valueLabel={valueLabel}>{null}</ChartFrame>;

  return (
    <ChartFrame title={title} subtitle={subtitle} data={data} valueLabel={valueLabel}>
      <div className="relative h-48 pl-10" onMouseLeave={() => setHover(null)}>
        <div className="absolute inset-0">
          <YGrid max={max} />
        </div>
        <div className="relative h-full">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
            <path d={area} className="fill-primary/10" />
            <path d={path} className="fill-none stroke-primary" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
          </svg>
          {hover != null && <div className="absolute inset-y-0 w-px bg-border" style={{ left: `${x(hover)}%` }} />}
          <span
            className="absolute size-2.5 -translate-x-1/2 translate-y-1/2 rounded-full bg-primary ring-2 ring-card"
            style={{ left: `${x(active)}%`, bottom: `${100 - y(data[active].value)}%` }}
          />
          {hover == null && last && (
            <span className="absolute -translate-y-full pb-2 text-xs font-semibold tabular-nums" style={{ right: 0, bottom: `${100 - y(last.value)}%` }}>
              {numberFormat.format(last.value)}
            </span>
          )}
          {hover != null && (
            <div
              className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 whitespace-nowrap rounded-md border bg-card px-2.5 py-1.5 text-xs shadow-md"
              style={{ left: `${Math.min(88, Math.max(12, x(hover)))}%` }}
            >
              <p className="font-medium">{data[hover].hint ?? data[hover].label}</p>
              <p className="tabular-nums text-muted-foreground">
                {numberFormat.format(data[hover].value)} {valueLabel.toLowerCase()}
              </p>
            </div>
          )}
          <div className="absolute inset-0 flex">
            {data.map((d, i) => (
              <div key={d.label} className="h-full flex-1" onMouseEnter={() => setHover(i)} />
            ))}
          </div>
        </div>
      </div>
      <div className="mt-2 flex pl-10">
        {data.map((d, i) => (
          <span key={d.label} className="flex-1 text-center text-[11px] text-muted-foreground">
            {i % every === 0 || i === n - 1 ? d.label : ""}
          </span>
        ))}
      </div>
    </ChartFrame>
  );
}
