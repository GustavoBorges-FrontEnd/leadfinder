import "server-only";
import { distanceKm, type PlaceResult } from "@/lib/leads/shared";

/**
 * Busca de estabelecimentos no OpenStreetMap — gratuita, sem chave e sem cartão.
 *   - Nominatim: encontra a cidade/bairro (https://operations.osmfoundation.org/policies/nominatim/)
 *   - Overpass API: lista os estabelecimentos do segmento naquela área
 * Licença dos dados: ODbL. Podem ser guardados e exportados, desde que se cite
 * "© OpenStreetMap contributors" (feito na tela e nas planilhas).
 * Os servidores públicos são gratuitos e pedem uso moderado: há cache e limite por usuário.
 */

const NOMINATIM = process.env.NOMINATIM_URL || "https://nominatim.openstreetmap.org";
/** Servidores Overpass públicos, tentados em ordem (o principal às vezes fica sem capacidade). */
const OVERPASS_URLS = (process.env.OVERPASS_URLS || "https://overpass-api.de/api/interpreter,https://maps.mail.ru/osm/tools/overpass/api/interpreter,https://overpass.private.coffee/api/interpreter")
  .split(",")
  .map((u) => u.trim())
  .filter(Boolean);
const MAX_RESULTS = 300;

export const OSM_ATTRIBUTION = "© OpenStreetMap contributors (ODbL)";

function userAgent() {
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
  const contact = process.env.OSM_CONTACT_EMAIL ?? "";
  return `LeadFinder/1.0 (${[site, contact].filter(Boolean).join("; ") || "leadfinder"})`;
}

export class OsmError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

// ---------------------------------------------------------------- Segmentos → etiquetas do OSM

type TagFilter = [key: string, value: string | null]; // null = qualquer valor

export const OSM_SEGMENT_TAGS: Record<string, TagFilter[]> = {
  restaurantes: [["amenity", "restaurant"], ["amenity", "fast_food"]],
  clinicas_odontologicas: [["amenity", "dentist"], ["healthcare", "dentist"]],
  clinicas_medicas: [["amenity", "clinic"], ["amenity", "doctors"], ["healthcare", "clinic"], ["healthcare", "doctor"]],
  academias: [["leisure", "fitness_centre"]],
  imobiliarias: [["office", "estate_agent"], ["shop", "estate_agent"]],
  saloes_beleza: [["shop", "beauty"], ["shop", "hairdresser"]],
  advocacia: [["office", "lawyer"]],
  oficinas: [["shop", "car_repair"]],
  lojas: [["shop", null]],
  tecnologia: [["office", "it"], ["shop", "computer"], ["office", "telecommunication"]],
};

const CATEGORY_PT: Record<string, string> = {
  restaurant: "Restaurante",
  fast_food: "Lanchonete",
  cafe: "Café",
  dentist: "Dentista",
  clinic: "Clínica",
  doctors: "Consultório médico",
  doctor: "Consultório médico",
  fitness_centre: "Academia",
  estate_agent: "Imobiliária",
  beauty: "Salão de beleza",
  hairdresser: "Cabeleireiro",
  lawyer: "Advocacia",
  car_repair: "Oficina mecânica",
  it: "Tecnologia",
  computer: "Informática",
  telecommunication: "Telecomunicações",
  clothes: "Loja de roupas",
  shoes: "Calçados",
  supermarket: "Supermercado",
  convenience: "Conveniência",
  bakery: "Padaria",
  pharmacy: "Farmácia",
  butcher: "Açougue",
  hardware: "Material de construção",
  furniture: "Móveis",
  mobile_phone: "Celulares",
  optician: "Ótica",
  pet: "Pet shop",
  florist: "Floricultura",
  jewelry: "Joalheria",
  bicycle: "Bicicletas",
  car: "Concessionária",
  books: "Livraria",
  gift: "Presentes",
  cosmetics: "Cosméticos",
  department_store: "Loja de departamento",
  electronics: "Eletrônicos",
};

function categoryOf(tags: Record<string, string>): string | null {
  for (const key of ["amenity", "shop", "office", "healthcare", "leisure", "craft"]) {
    const v = tags[key];
    if (v) return CATEGORY_PT[v] ?? v.replace(/_/g, " ");
  }
  return null;
}

// ---------------------------------------------------------------- Telefone

/** Converte telefones do OSM ("+55 21 2742-1234", "(21) 99999-0000", "021 ...") para formato internacional. */
export function osmPhoneToIntl(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const first = raw.split(/[;,/]/)[0]?.trim() ?? "";
  if (!first) return null;
  const hasPlus = first.startsWith("+");
  let d = first.replace(/\D/g, "");
  if (!d) return null;
  if (hasPlus) return d.length >= 10 && d.length <= 15 ? `+${d}` : null;
  if (d.startsWith("55") && (d.length === 12 || d.length === 13)) return `+${d}`;
  if (d.startsWith("0")) d = d.replace(/^0+/, "");
  if (d.length === 10 || d.length === 11) return `+55${d}`;
  return null;
}

function formatBrPhone(intl: string | null, raw: string | null): string | null {
  if (!intl) return raw;
  const d = intl.replace(/\D/g, "");
  if (!d.startsWith("55")) return raw ?? intl;
  const n = d.slice(2);
  if (n.length === 11) return `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}`;
  if (n.length === 10) return `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}`;
  return raw ?? intl;
}

// ---------------------------------------------------------------- Cache simples em memória

const cache = new Map<string, { at: number; value: unknown }>();
async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as T;
  const value = await fn();
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 500) cache.delete(cache.keys().next().value as string);
  return value;
}

// ---------------------------------------------------------------- Nominatim (localizar a região)

export type OsmArea = {
  lat: number;
  lng: number;
  /** id de área do Overpass quando o resultado é um limite (cidade/bairro); null quando é um ponto. */
  areaId: number | null;
  label: string;
};

export async function geocodeArea(query: string, countryCode: string): Promise<OsmArea | null> {
  return cached(`geo:${countryCode}:${query.toLowerCase()}`, 7 * 24 * 3600_000, async () => {
    const url = `${NOMINATIM}/search?${new URLSearchParams({
      q: query,
      format: "jsonv2",
      limit: "1",
      countrycodes: countryCode.toLowerCase(),
      "accept-language": "pt-BR",
    })}`;
    const res = await fetch(url, { headers: { "User-Agent": userAgent() }, cache: "no-store", signal: AbortSignal.timeout(15000) });
    if (!res.ok) {
      console.error("[osm] nominatim", res.status);
      throw new OsmError("Não foi possível localizar a região agora. Tente novamente em instantes.", res.status === 429 ? 429 : 502);
    }
    const data = (await res.json()) as { lat: string; lon: string; osm_type: string; osm_id: number; display_name: string }[];
    const r = data[0];
    if (!r) return null;
    return {
      lat: Number(r.lat),
      lng: Number(r.lon),
      areaId: r.osm_type === "relation" ? 3600000000 + r.osm_id : r.osm_type === "way" ? 2400000000 + r.osm_id : null,
      label: r.display_name,
    };
  });
}

// ---------------------------------------------------------------- Overpass (listar estabelecimentos)

/** Escapa texto do usuário para uso em regex do Overpass dentro de aspas. */
function overpassRegex(text: string) {
  return text
    .replace(/[\\.*+?^${}()|[\]]/g, "\\$&")
    .replace(/"/g, '\\"')
    .slice(0, 60);
}

export type OsmSearchParams = {
  segment: string; // valor de SEGMENTS
  customText?: string; // para "outro"
  area: OsmArea;
  radiusKm?: number | null; // quando há raio ou a área é um ponto
};

type OverpassElement = {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};

/**
 * Executa a consulta tentando os servidores em ordem, com espera crescente entre as rodadas.
 * Respostas que não são JSON (páginas de erro) contam como falha. Orçamento total ~45 s.
 */
async function runOverpass(query: string): Promise<OverpassElement[]> {
  const deadline = Date.now() + 45_000;
  let lastStatus = 0;
  for (let round = 0; round < 3; round++) {
    for (const url of OVERPASS_URLS) {
      const remaining = deadline - Date.now();
      if (remaining < 3000) break;
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json", "User-Agent": userAgent() },
          body: new URLSearchParams({ data: query }).toString(),
          cache: "no-store",
          signal: AbortSignal.timeout(Math.min(25_000, remaining)),
        });
        lastStatus = res.status;
        const text = await res.text();
        if (!res.ok || !text.trimStart().startsWith("{")) {
          console.warn("[osm] overpass falhou", url, res.status, text.replace(/\s+/g, " ").slice(0, 160));
          continue;
        }
        const json = JSON.parse(text) as { elements?: OverpassElement[]; remark?: string };
        if (json.remark && /runtime error|timed out/i.test(json.remark)) {
          console.warn("[osm] overpass remark", url, json.remark.slice(0, 160));
          continue;
        }
        return json.elements ?? [];
      } catch (err) {
        console.warn("[osm] overpass erro", url, err instanceof Error ? err.message : err);
      }
    }
    if (Date.now() + 2000 * (round + 1) >= deadline) break;
    await new Promise((ok) => setTimeout(ok, 2000 * (round + 1)));
  }
  throw new OsmError("O serviço de mapas gratuito está ocupado agora. Tente novamente em alguns instantes.", lastStatus === 429 ? 429 : 503);
}

export async function searchOsm(p: OsmSearchParams): Promise<{ places: PlaceResult[]; fetched: number }> {
  const useRadius = Boolean(p.radiusKm) || p.area.areaId == null;
  const radiusM = Math.round(Math.min(50, p.radiusKm || 3) * 1000);
  const scope = useRadius ? `(around:${radiusM},${p.area.lat},${p.area.lng})` : "(area.a)";

  let selectors: string[];
  if (p.segment === "outro") {
    const rx = overpassRegex(p.customText ?? "");
    if (!rx) throw new OsmError("Descreva o segmento que deseja pesquisar.", 400);
    selectors = [`nwr["name"~"${rx}",i]${scope};`, `nwr["shop"~"${rx}",i]${scope};`, `nwr["amenity"~"${rx}",i]${scope};`, `nwr["office"~"${rx}",i]${scope};`];
  } else {
    const tags = OSM_SEGMENT_TAGS[p.segment];
    if (!tags) throw new OsmError("Segmento não suportado.", 400);
    selectors = tags.map(([k, v]) => (v ? `nwr["${k}"="${v}"]${scope};` : `nwr["${k}"]${scope};`));
  }

  const query = `[out:json][timeout:25];${useRadius ? "" : `area(${p.area.areaId})->.a;`}(${selectors.join("")});out center tags ${MAX_RESULTS};`;

  const elements = await cached(`ovp:${query}`, 30 * 60_000, () => runOverpass(query));

  const center = useRadius || p.radiusKm ? { lat: p.area.lat, lng: p.area.lng } : null;
  const seen = new Set<string>();
  const places: PlaceResult[] = [];
  for (const el of elements) {
    const t = el.tags ?? {};
    const name = t.name ?? t.brand;
    if (!name) continue;
    const lat = el.lat ?? el.center?.lat ?? null;
    const lng = el.lon ?? el.center?.lon ?? null;
    const id = `osm:${el.type}/${el.id}`;
    if (seen.has(id)) continue;
    seen.add(id);

    const rawPhone = t["contact:whatsapp"] ?? t["contact:mobile"] ?? t.phone ?? t["contact:phone"] ?? t.mobile ?? null;
    const intl = osmPhoneToIntl(rawPhone);
    const street = [t["addr:street"], t["addr:housenumber"]].filter(Boolean).join(", ");
    const neighborhood = t["addr:suburb"] ?? t["addr:neighbourhood"] ?? t["addr:district"] ?? null;
    const city = t["addr:city"] ?? null;
    const state = t["addr:state"] ?? null;
    const address = [street, neighborhood, city, state].filter(Boolean).join(" – ") || null;
    const website = t.website ?? t["contact:website"] ?? t.url ?? null;

    places.push({
      id,
      name,
      category: categoryOf(t),
      address,
      neighborhood,
      city,
      state,
      phone: formatBrPhone(intl, rawPhone),
      phoneIntl: intl,
      website: website && /^https?:\/\//i.test(website) ? website : website ? `https://${website}` : null,
      rating: null,
      reviews: null,
      lat,
      lng,
      mapsUrl: `https://www.openstreetmap.org/${el.type}/${el.id}`,
      distanceKm: center && lat != null && lng != null ? Math.round(distanceKm(center, { lat, lng }) * 10) / 10 : null,
    });
  }

  places.sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0) || a.name.localeCompare(b.name, "pt-BR"));
  return { places, fetched: elements.length };
}
