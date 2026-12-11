import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/controls";
import { cn, numberFormat } from "@/lib/utils";

export function Stat({ label, value, hint, tone }: { label: string; value: number | string; hint?: string; tone?: "warning" | "destructive" }) {
  return (
    <Card>
      <CardContent className="space-y-1 p-5">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        <p className={cn("font-display text-3xl font-bold tabular-nums", tone === "warning" && "text-warning", tone === "destructive" && "text-destructive")}>
          {typeof value === "number" ? numberFormat.format(value) : value}
        </p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}

/** Barra de consumo de uma cota (verde → amarelo a partir de 80% → vermelho no limite). */
export function QuotaBar({ label, used, cap, sku }: { label: string; used: number; cap: number; sku: string }) {
  const pct = cap > 0 ? (used / cap) * 100 : 100;
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium">{label}</span>
        <span className={cn("tabular-nums", pct >= 100 ? "font-semibold text-destructive" : pct >= 80 ? "font-semibold text-warning" : "text-muted-foreground")}>
          {numberFormat.format(used)} / {numberFormat.format(cap)}
        </span>
      </div>
      <Progress value={pct} />
      <p className="text-[11px] text-muted-foreground">{sku}</p>
    </div>
  );
}
