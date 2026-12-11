"use client";

import { Ban, Copy, ExternalLink, Globe, MapPin, Phone, Star, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/controls";
import { phoneKind, whatsappLink, type PlaceResult, type WhatsAppMode } from "@/lib/leads/shared";
import { cn, numberFormat } from "@/lib/utils";

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2c-1.5 0-3-.4-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.7.3-.2.3-.9.9-.9 2.2s.9 2.5 1 2.7c.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z" />
    </svg>
  );
}

type Props = {
  place: PlaceResult;
  message: string;
  selected: boolean;
  optedOut: boolean;
  contacted: boolean;
  checked: boolean;
  saved: boolean;
  waMode: WhatsAppMode;
  onCheck: (checked: boolean) => void;
  onSelect: () => void;
  onCopy: () => void;
  onOptOut: () => void;
  onUndoOptOut: () => void;
  onContact: () => void;
};

export function ResultCard({ place, message, selected, optedOut, contacted, checked, saved, waMode, onCheck, onSelect, onCopy, onOptOut, onUndoOptOut, onContact }: Props) {
  const kind = phoneKind(place.phoneIntl);
  const wa = place.phoneIntl ? whatsappLink(place.phoneIntl, message, waMode) : null;

  return (
    <article
      onClick={onSelect}
      className={cn(
        "cursor-pointer space-y-3 rounded-xl border bg-card p-4 transition-all hover:border-primary/40 hover:shadow-sm",
        selected && "border-primary ring-2 ring-primary/15",
      )}
    >
      <header className="flex items-start justify-between gap-3">
        <input
          type="checkbox"
          checked={checked}
          disabled={saved}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => onCheck(e.target.checked)}
          className="mt-1 size-4 shrink-0 rounded border-input accent-[hsl(var(--primary))] disabled:opacity-40"
          aria-label={saved ? `${place.name} já está em Meus Leads` : `Selecionar ${place.name}`}
        />
        <div className="min-w-0 flex-1 space-y-1">
          <h3 className="truncate font-sans text-[15px] font-semibold">{place.name}</h3>
          <div className="flex flex-wrap items-center gap-1.5">
            {place.category && <Badge>{place.category}</Badge>}
            {place.rating != null && (
              <Badge tone="warning">
                <Star className="size-3 fill-current" /> {place.rating.toFixed(1)}
                <span className="opacity-70">({numberFormat.format(place.reviews ?? 0)})</span>
              </Badge>
            )}
            {!place.website && <Badge tone="signal">Sem site</Badge>}
            {contacted && <Badge tone="success">Conversa aberta</Badge>}
            {saved && <Badge tone="primary">Em Meus Leads</Badge>}
          </div>
        </div>
        {place.distanceKm != null && (
          <span className="shrink-0 text-xs font-medium tabular-nums text-muted-foreground">{place.distanceKm.toLocaleString("pt-BR")} km</span>
        )}
      </header>

      <dl className="space-y-1.5 text-sm text-muted-foreground">
        {place.address && (
          <div className="flex gap-2">
            <MapPin className="mt-0.5 size-4 shrink-0" />
            <dd className="line-clamp-2">{place.address}</dd>
          </div>
        )}
        {place.phone && (
          <div className="flex items-center gap-2">
            <Phone className="size-4 shrink-0" />
            <dd className="text-foreground">{place.phone}</dd>
            {kind === "mobile" && <Badge tone="success">Celular</Badge>}
            {kind === "landline" && <Badge>Fixo</Badge>}
          </div>
        )}
        {place.website && (
          <div className="flex items-center gap-2">
            <Globe className="size-4 shrink-0" />
            <a href={place.website} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="truncate text-primary hover:underline">
              {place.website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
            </a>
          </div>
        )}
      </dl>

      <footer className="flex flex-wrap items-center gap-2 border-t pt-3" onClick={(e) => e.stopPropagation()}>
        {optedOut ? (
          <>
            <Badge tone="default" className="gap-1.5 py-1">
              <Ban className="size-3.5" /> Pediu para não ser contatado
            </Badge>
            <Button variant="ghost" size="sm" onClick={onUndoOptOut}>
              <Undo2 /> Desfazer
            </Button>
          </>
        ) : wa ? (
          <>
            <Button
              asChild
              size="sm"
              variant={kind === "mobile" ? "default" : "outline"}
              className={kind === "mobile" ? "bg-[#1FAF38] shadow-[#1FAF38]/25 hover:bg-[#1A9A31]" : ""}
            >
              <a href={wa} target="_blank" rel="noopener noreferrer" onClick={onContact} title={kind === "landline" ? "Telefone fixo — pode não ter WhatsApp" : "Abrir conversa com a mensagem pronta"}>
                <WhatsAppIcon className="size-4" /> {kind === "landline" ? "Tentar WhatsApp" : "WhatsApp"}
              </a>
            </Button>
            <Button variant="ghost" size="sm" onClick={onCopy} title="Copiar mensagem">
              <Copy /> Copiar texto
            </Button>
          </>
        ) : (
          <span className="text-xs text-muted-foreground">Sem telefone cadastrado</span>
        )}

        <div className="ml-auto flex items-center gap-1">
          {place.mapsUrl && (
            <Button asChild variant="ghost" size="icon" title="Abrir no Google Maps">
              <a href={place.mapsUrl} target="_blank" rel="noopener noreferrer" aria-label="Abrir no Google Maps">
                <ExternalLink />
              </a>
            </Button>
          )}
          {wa && !optedOut && (
            <Button variant="ghost" size="icon" onClick={onOptOut} title="Marcar como “não contatar”" aria-label="Marcar como não contatar">
              <Ban />
            </Button>
          )}
        </div>
      </footer>
    </article>
  );
}
