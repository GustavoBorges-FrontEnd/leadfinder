import { cn } from "@/lib/utils";

/**
 * Marca do LeadFinder: um pino de mapa cujo "olho" é um radar —
 * a ideia de varrer uma região e encontrar o ponto certo.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden className={cn("size-8", className)}>
      <rect width="32" height="32" rx="9" fill="hsl(var(--primary))" />
      <path
        d="M16 6.5c-4.7 0-8.5 3.7-8.5 8.3 0 5.6 6.6 10.6 7.7 11.4.5.3 1.1.3 1.6 0 1.1-.8 7.7-5.8 7.7-11.4 0-4.6-3.8-8.3-8.5-8.3Z"
        fill="white"
      />
      <circle cx="16" cy="14.8" r="4.6" stroke="hsl(var(--primary))" strokeWidth="1.4" opacity="0.35" />
      <path d="M16 14.8 19.6 12" stroke="hsl(var(--primary))" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="16" cy="14.8" r="1.7" fill="hsl(var(--signal))" />
    </svg>
  );
}

export function Logo({ className, inverted = false }: { className?: string; inverted?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className={cn("font-display text-lg font-bold tracking-tight", inverted ? "text-white" : "text-foreground")}>
        Lead<span className="text-primary">Finder</span>
      </span>
    </span>
  );
}
