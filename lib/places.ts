import "server-only";
import { distanceKm, type PlaceResult } from "@/lib/leads/shared";

/**
 * Cliente da Google Places API (New) — Text Search.
 * Docs: https://developers.google.com/maps/documentation/places/web-service/text-search
 *
 * A chave fica só no servidor (GOOGLE_PLACES_API_KEY). A API devolve até 20 resultados por página
 * e no máximo 60 por consulta (3 páginas).
 */

const ENDPOINT = "https://places.googleapis.com/v1/places:searchText";
const PAGE_SIZE = 20;

// Campos pedidos. Telefone, site e avaliações entram no SKU "Text Search Enterprise" — o mais caro.
const RESULT_FIELDS = [
  "places.id",
  "places.displayName",
  "places.formattedAddress",
  "places.addressComponents",
  "places.location",
  "places.nationalPhoneNumber",
  "places.internationalPhoneNumber",
  "places.websiteUri",
  "places.rating",
  "places.userRatingCount",
  "places.googleMapsUri",
  "places.primaryTypeDisplayName",
  "places.businessStatus",
  "nextPageToken",
].join(",");

export class PlacesError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export function isPlacesConfigured() {
  return Boolean(process.env.GOOGLE_PLACES_API_KEY);
}

type ApiPlace = {
  id: string;
  displayName?: { text: string };
  formattedAddress?: string;
  addressComponents?: { longText: string; shortText: string; types: string[] }[];
  location?: { latitude: number; longitude: number };
  nationalPhoneNumber?: string;
  internationalPhoneNumber?: string;
  websiteUri?: string;
  rating?: number;
  userRatingCount?: number;
  googleMapsUri?: string;
  primaryTypeDisplayName?: { text: string };
  businessStatus?: string;
};

type Center = { lat: number; lng: number };

export type TextSearchParams = {
  textQuery: string;
  regionCode: string;
  center?: Center | null;
  radiusKm?: number | null;
  minRating?: number | null;
  pageToken?: string | null;
};

async function call(body: Record<string, unknown>, fieldMask: string) {
  const key = process.env.GOOGLE_PLACES_API_KEY;
  if (!key) throw new PlacesError("A integração com o Google Places não está configurada.", 503);

  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": fieldMask,
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error("[places] erro", res.status, detail.slice(0, 500));
    if (res.status === 429) throw new PlacesError("Limite de consultas do Google atingido. Tente em alguns minutos.", 429);
    if (res.status === 403) throw new PlacesError("A chave do Google Places foi recusada. Verifique se a Places API (New) está ativa e o faturamento configurado.", 502);
    throw new PlacesError("O Google Places não respondeu como esperado. Tente novamente.", 502);
  }
  return res.json();
}

/** Encontra o centro de uma região (bairro/cidade) para aplicar o raio de distância. */
export async function geocodeRegion(text: string, regionCode: string): Promise<Center | null> {
  const data = (await call(
    { textQuery: text, regionCode, languageCode: "pt-BR", pageSize: 1 },
    "places.location",
  )) as { places?: ApiPlace[] };
  const loc = data.places?.[0]?.location;
  return loc ? { lat: loc.latitude, lng: loc.longitude } : null;
}

function component(p: ApiPlace, ...types: string[]) {
  for (const t of types) {
    const c = p.addressComponents?.find((ac) => ac.types.includes(t));
    if (c) return c;
  }
  return undefined;
}

function toResult(p: ApiPlace, center?: Center | null): PlaceResult {
  const lat = p.location?.latitude ?? null;
  const lng = p.location?.longitude ?? null;
  return {
    id: p.id,
    name: p.displayName?.text ?? "Sem nome",
    category: p.primaryTypeDisplayName?.text ?? null,
    address: p.formattedAddress ?? null,
    neighborhood: component(p, "sublocality_level_1", "sublocality", "neighborhood")?.longText ?? null,
    city: component(p, "administrative_area_level_2", "locality")?.longText ?? null,
    state: component(p, "administrative_area_level_1")?.shortText ?? null,
    phone: p.nationalPhoneNumber ?? null,
    phoneIntl: p.internationalPhoneNumber ?? null,
    website: p.websiteUri ?? null,
    rating: p.rating ?? null,
    reviews: p.userRatingCount ?? null,
    lat,
    lng,
    mapsUrl: p.googleMapsUri ?? null,
    distanceKm: center && lat != null && lng != null ? Math.round(distanceKm(center, { lat, lng }) * 10) / 10 : null,
  };
}

// ---------------------------------------------------------------- Place Details (Meus Leads)

export type PlaceBasic = {
  id: string;
  name: string;
  category: string | null;
  address: string | null;
  neighborhood: string | null;
  city: string | null;
  state: string | null;
  mapsUrl: string | null;
  closed: boolean;
};

export type PlaceContact = {
  id: string;
  phone: string | null;
  phoneIntl: string | null;
  website: string | null;
  rating: number | null;
  reviews: number | null;
};

const BASIC_FIELDS = "id,displayName,formattedAddress,addressComponents,googleMapsUri,primaryTypeDisplayName,businessStatus"; // SKU Pro
const CONTACT_FIELDS = "id,nationalPhoneNumber,internationalPhoneNumber,websiteUri,rating,userRatingCount"; // SKU Enterprise

async function details(placeId: string, fields: string): Promise<ApiPlace | null> {
  const key = process.env.GOOGLE_PLACES_API_KEY;
  if (!key) throw new PlacesError("A integração com o Google Places não está configurada.", 503);
  if (!/^[A-Za-z0-9_-]{10,400}$/.test(placeId)) return null;

  const res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?languageCode=pt-BR`, {
    headers: { "X-Goog-Api-Key": key, "X-Goog-FieldMask": fields },
    cache: "no-store",
  });
  if (res.status === 404) return null; // lugar removido do Google
  if (!res.ok) {
    console.error("[places] details", res.status, (await res.text().catch(() => "")).slice(0, 300));
    if (res.status === 429) throw new PlacesError("Limite de consultas do Google atingido.", 429);
    throw new PlacesError("O Google Places não respondeu como esperado.", 502);
  }
  return res.json();
}

export async function placeBasic(placeId: string): Promise<PlaceBasic | null> {
  const p = await details(placeId, BASIC_FIELDS);
  if (!p) return null;
  return {
    id: placeId,
    name: p.displayName?.text ?? "Sem nome",
    category: p.primaryTypeDisplayName?.text ?? null,
    address: p.formattedAddress ?? null,
    neighborhood: component(p, "sublocality_level_1", "sublocality", "neighborhood")?.longText ?? null,
    city: component(p, "administrative_area_level_2", "locality")?.longText ?? null,
    state: component(p, "administrative_area_level_1")?.shortText ?? null,
    mapsUrl: p.googleMapsUri ?? null,
    closed: p.businessStatus === "CLOSED_PERMANENTLY",
  };
}

export async function placeContact(placeId: string): Promise<PlaceContact | null> {
  const p = await details(placeId, CONTACT_FIELDS);
  if (!p) return null;
  return {
    id: placeId,
    phone: p.nationalPhoneNumber ?? null,
    phoneIntl: p.internationalPhoneNumber ?? null,
    website: p.websiteUri ?? null,
    rating: p.rating ?? null,
    reviews: p.userRatingCount ?? null,
  };
}

export async function textSearch(params: TextSearchParams) {
  // Os parâmetros precisam ser idênticos entre páginas — por isso são reconstruídos a partir da pesquisa salva.
  const body: Record<string, unknown> = {
    textQuery: params.textQuery,
    regionCode: params.regionCode,
    languageCode: "pt-BR",
    pageSize: PAGE_SIZE,
  };
  if (params.center && params.radiusKm) {
    body.locationBias = {
      circle: {
        center: { latitude: params.center.lat, longitude: params.center.lng },
        radius: Math.min(params.radiusKm * 1000, 50000), // máximo aceito pela API
      },
    };
  }
  if (params.minRating) body.minRating = Math.min(5, Math.max(0, Math.floor(params.minRating * 2) / 2));
  if (params.pageToken) body.pageToken = params.pageToken;

  const data = (await call(body, RESULT_FIELDS)) as { places?: ApiPlace[]; nextPageToken?: string };
  const places = (data.places ?? [])
    .filter((p) => p.businessStatus !== "CLOSED_PERMANENTLY")
    .map((p) => toResult(p, params.center));

  return { places, fetched: data.places?.length ?? 0, nextPageToken: data.nextPageToken ?? null };
}
