// Definições compartilhadas de Meus Leads (servidor e navegador).
import { LEAD_STATUSES, type LeadStatus } from "@/types";

export type LeadRow = {
  id: string;
  place_id: string | null;
  search_id: string | null;
  source: "google_places" | "openstreetmap" | "manual";
  /** Preenchidos só para leads do OpenStreetMap (dados do Google não são guardados). */
  name: string | null;
  category: string | null;
  phone: string | null;
  phone_e164: string | null;
  address: string | null;
  website: string | null;
  segment: string | null;
  city: string | null;
  state: string | null;
  neighborhood: string | null;
  country: string | null;
  label: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  status: LeadStatus;
  whatsapp_opt_out: boolean;
  last_contact_at: string | null;
  found_at: string;
  updated_at: string;
};

export const LEAD_COLUMNS =
  "id, place_id, search_id, source, name, category, phone, phone_e164, address, website, segment, city, state, neighborhood, country, label, contact_name, contact_phone, contact_email, status, whatsapp_opt_out, last_contact_at, found_at, updated_at";

export const STATUS_TONE: Record<LeadStatus, "default" | "primary" | "success" | "warning" | "signal"> = {
  novo: "signal",
  pendente: "warning",
  contatado: "primary",
  respondeu: "primary",
  interessado: "success",
  nao_interessado: "default",
  convertido: "success",
};

export const statusLabel = (s: string) => LEAD_STATUSES.find((x) => x.value === s)?.label ?? s;

export const SORTS = [
  { value: "recentes", label: "Salvos recentemente", column: "found_at", ascending: false },
  { value: "antigos", label: "Salvos há mais tempo", column: "found_at", ascending: true },
  { value: "contato", label: "Último contato", column: "last_contact_at", ascending: false },
  { value: "status", label: "Status", column: "status", ascending: true },
  { value: "segmento", label: "Segmento (A–Z)", column: "segment", ascending: true },
  { value: "cidade", label: "Cidade (A–Z)", column: "city", ascending: true },
] as const;

export type LeadFilters = { q: string; status: string; segmento: string; cidade: string; ordem: string };

export function parseFilters(sp: Record<string, string | undefined>): LeadFilters {
  return {
    q: (sp.q ?? "").slice(0, 80),
    status: LEAD_STATUSES.some((s) => s.value === sp.status) ? sp.status! : "",
    segmento: (sp.segmento ?? "").slice(0, 120),
    cidade: (sp.cidade ?? "").slice(0, 120),
    ordem: SORTS.some((s) => s.value === sp.ordem) ? sp.ordem! : "recentes",
  };
}

/** Escapa curingas para uso em ilike do PostgREST. */
export function likeTerm(q: string) {
  return `%${q.replace(/[%_,()\\]/g, " ").trim()}%`;
}

/**
 * Link para abrir o lugar no Google Maps a partir do Place ID (formato de URL documentado pelo Google).
 * O Place ID é o único identificador do Google que os termos permitem guardar.
 */
export function mapsLinkFromPlaceId(placeId: string | null) {
  if (!placeId) return "";
  const osm = /^osm:(node|way|relation)\/(\d+)$/.exec(placeId);
  if (osm) return `https://www.openstreetmap.org/${osm[1]}/${osm[2]}`;
  return `https://www.google.com/maps/search/?api=1&query=Google&query_place_id=${encodeURIComponent(placeId)}`;
}

/** Colunas da exportação de Meus Leads — só dados do próprio usuário + o link do Maps. */
export const LEAD_EXPORT_COLUMNS = [
  { key: "empresa", label: "Empresa", width: 30, value: (r: LeadRow) => r.name ?? r.label ?? "" },
  { key: "telefone_empresa", label: "Telefone da empresa", width: 18, value: (r: LeadRow) => r.phone ?? "" },
  { key: "endereco", label: "Endereço", width: 36, value: (r: LeadRow) => r.address ?? "" },
  { key: "site", label: "Site", width: 26, value: (r: LeadRow) => r.website ?? "" },
  { key: "identificacao", label: "Identificação", width: 30, value: (r: LeadRow) => r.label ?? "" },
  { key: "segmento", label: "Segmento", width: 24, value: (r: LeadRow) => r.segment ?? "" },
  { key: "cidade", label: "Cidade", width: 20, value: (r: LeadRow) => r.city ?? "" },
  { key: "bairro", label: "Bairro", width: 20, value: (r: LeadRow) => r.neighborhood ?? "" },
  { key: "estado", label: "Estado", width: 9, value: (r: LeadRow) => r.state ?? "" },
  { key: "status", label: "Status", width: 20, value: (r: LeadRow) => statusLabel(r.status) },
  { key: "contato", label: "Pessoa de contato", width: 22, value: (r: LeadRow) => r.contact_name ?? "" },
  { key: "telefone", label: "Telefone informado", width: 18, value: (r: LeadRow) => r.contact_phone ?? "" },
  { key: "email", label: "E-mail", width: 26, value: (r: LeadRow) => r.contact_email ?? "" },
  { key: "ultimo_contato", label: "Último contato", width: 17, value: (r: LeadRow) => (r.last_contact_at ? new Date(r.last_contact_at) : "") },
  { key: "salvo_em", label: "Salvo em", width: 17, value: (r: LeadRow) => new Date(r.found_at) },
  { key: "maps", label: "Ver no mapa", width: 16, value: (r: LeadRow) => mapsLinkFromPlaceId(r.place_id) },
] as const;

export type LeadExportKey = (typeof LEAD_EXPORT_COLUMNS)[number]["key"] | "observacoes" | "whatsapp" | "mensagem";
export const DEFAULT_LEAD_EXPORT: LeadExportKey[] = ["empresa", "telefone_empresa", "whatsapp", "mensagem", "segmento", "cidade", "bairro", "status", "ultimo_contato", "maps"];
