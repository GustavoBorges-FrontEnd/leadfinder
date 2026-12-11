// Tipos e funções puras usadas tanto no servidor quanto no navegador.

export const SEGMENTS = [
  { value: "restaurantes", label: "Restaurantes", query: "restaurantes" },
  { value: "clinicas_odontologicas", label: "Clínicas odontológicas", query: "clínicas odontológicas" },
  { value: "clinicas_medicas", label: "Clínicas médicas", query: "clínicas médicas" },
  { value: "academias", label: "Academias", query: "academias" },
  { value: "imobiliarias", label: "Imobiliárias", query: "imobiliárias" },
  { value: "saloes_beleza", label: "Salões de beleza", query: "salões de beleza" },
  { value: "advocacia", label: "Escritórios de advocacia", query: "escritórios de advocacia" },
  { value: "oficinas", label: "Oficinas mecânicas", query: "oficinas mecânicas" },
  { value: "lojas", label: "Lojas", query: "lojas" },
  { value: "tecnologia", label: "Empresas de tecnologia", query: "empresas de tecnologia" },
  { value: "outro", label: "Outro segmento…", query: "" },
] as const;

export type SegmentValue = (typeof SEGMENTS)[number]["value"];

export const COUNTRIES = [
  { value: "BR", label: "Brasil", name: "Brasil", ddi: "55" },
  { value: "PT", label: "Portugal", name: "Portugal", ddi: "351" },
  { value: "AR", label: "Argentina", name: "Argentina", ddi: "54" },
  { value: "US", label: "Estados Unidos", name: "United States", ddi: "1" },
] as const;

export const BR_STATES = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA",
  "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
] as const;

export type SearchFilters = {
  withPhone: boolean;
  withWebsite: boolean;
  withoutWebsite: boolean;
  withAddress: boolean;
  withReviews: boolean;
  minReviews?: number | null;
  maxReviews?: number | null;
  minRating?: number | null;
};

/**
 * Resultado exibido na tela. Esses dados vêm da Google Places API e, pelos termos do
 * Google Maps Platform, NÃO são gravados no banco nem exportados — só exibidos.
 */
export type PlaceResult = {
  id: string; // Place ID (o único campo que os termos permitem guardar)
  name: string;
  category: string | null;
  address: string | null;
  neighborhood: string | null;
  city: string | null;
  state: string | null;
  phone: string | null;
  phoneIntl: string | null;
  website: string | null;
  rating: number | null;
  reviews: number | null;
  lat: number | null;
  lng: number | null;
  mapsUrl: string | null;
  distanceKm: number | null;
};

export type SearchResponse = {
  searchId: string;
  places: PlaceResult[];
  fetched: number; // quantos a API devolveu nesta página (antes dos filtros)
  nextPageToken: string | null;
  page: number;
  usage: { used: number; limit: number };
};

// ---------------------------------------------------------------- Telefone / WhatsApp

export function digitsOnly(value: string | null | undefined) {
  return (value ?? "").replace(/\D/g, "");
}

export type PhoneKind = "mobile" | "landline" | "unknown";

/** Classifica um número em formato internacional. Só sabemos distinguir com segurança no Brasil. */
export function phoneKind(intl: string | null): PhoneKind {
  const d = digitsOnly(intl);
  if (!d) return "unknown";
  if (d.startsWith("55")) {
    const local = d.slice(4); // depois do 55 + DDD
    if (local.length === 9 && local.startsWith("9")) return "mobile";
    if (local.length === 8) return "landline";
  }
  return "unknown";
}

export type WhatsAppMode = "app" | "web";

/**
 * Link que abre a conversa no WhatsApp normal com a mensagem já escrita — a pessoa revisa e envia.
 *   app → wa.me (abre o aplicativo no celular ou no computador)
 *   web → WhatsApp Web direto no navegador
 */
export function whatsappLink(intl: string | null, message: string, mode: WhatsAppMode = "app"): string | null {
  const d = digitsOnly(intl);
  if (d.length < 10) return null;
  const text = encodeURIComponent(message);
  return mode === "web" ? `https://web.whatsapp.com/send?phone=${d}&text=${text}` : `https://wa.me/${d}?text=${text}`;
}

/** Número brasileiro digitado (com ou sem 55) → só dígitos com DDI. */
export function normalizeBrPhone(raw: string | null | undefined): string | null {
  const d = digitsOnly(raw);
  if (!d) return null;
  if (d.length === 10 || d.length === 11) return `55${d}`;
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) return d;
  if (d.length >= 10 && d.length <= 15) return d;
  return null;
}

// ---------------------------------------------------------------- Mensagem

export const DEFAULT_MESSAGE =
  "Olá, tudo bem? Encontrei a empresa {{nome_empresa}} e gostaria de apresentar uma solução que pode ajudar a melhorar a presença digital do seu negócio. Podemos conversar? (Se preferir não receber mensagens, é só me avisar.)";

export const MESSAGE_VARIABLES = [
  { key: "nome_empresa", label: "Nome da empresa" },
  { key: "cidade", label: "Cidade" },
  { key: "bairro", label: "Bairro" },
  { key: "segmento", label: "Segmento" },
] as const;

export function renderMessage(template: string, place: PlaceResult, segment: string) {
  const values: Record<string, string> = {
    nome_empresa: place.name,
    cidade: place.city ?? "",
    bairro: place.neighborhood ?? "",
    segmento: segment,
  };
  return template
    .replace(/\{\{\s*(\w+)\s*\}\}/g, (match, key: string) => (key in values ? values[key] : match))
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

// ---------------------------------------------------------------- Distância

export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371;
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// ---------------------------------------------------------------- Filtros

export function applyFilters(places: PlaceResult[], f: SearchFilters, maxDistanceKm?: number | null) {
  return places.filter((p) => {
    if (f.withPhone && !p.phone) return false;
    if (f.withWebsite && !p.website) return false;
    if (f.withoutWebsite && p.website) return false;
    if (f.withAddress && !p.address) return false;
    if (f.withReviews && !(p.reviews && p.reviews > 0)) return false;
    if (f.minReviews != null && (p.reviews ?? 0) < f.minReviews) return false;
    if (f.maxReviews != null && (p.reviews ?? 0) > f.maxReviews) return false;
    if (f.minRating != null && (p.rating ?? 0) < f.minRating) return false;
    if (maxDistanceKm != null && p.distanceKm != null && p.distanceKm > maxDistanceKm) return false;
    return true;
  });
}
