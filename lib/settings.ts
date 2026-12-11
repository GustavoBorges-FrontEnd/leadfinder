import "server-only";
import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Configurações da plataforma, editadas no painel do administrador (tabela app_settings).
 * Quando uma chave não existe no banco, vale a variável de ambiente correspondente e, por fim, o padrão.
 */
export type SearchProvider = "osm" | "google";

export type PlatformSettings = {
  search_provider: SearchProvider;
  signup_enabled: boolean;
  default_plan_id: string;
  announcement: string;
  google_free_tier_only: boolean;
  google_text_search_cap: number;
  google_geocode_cap: number;
  google_details_basic_cap: number;
  google_details_contact_cap: number;
  google_max_pages: number;
};

export const SETTING_KEYS = [
  "search_provider",
  "signup_enabled",
  "default_plan_id",
  "announcement",
  "google_free_tier_only",
  "google_text_search_cap",
  "google_geocode_cap",
  "google_details_basic_cap",
  "google_details_contact_cap",
  "google_max_pages",
] as const satisfies readonly (keyof PlatformSettings)[];

function envDefaults(): PlatformSettings {
  const freeTier = process.env.GOOGLE_FREE_TIER_ONLY !== "false";
  return {
    search_provider: process.env.SEARCH_PROVIDER === "google" ? "google" : "osm",
    signup_enabled: true,
    default_plan_id: process.env.DEFAULT_PLAN_ID ?? "basico",
    announcement: "",
    google_free_tier_only: freeTier,
    google_text_search_cap: Number(process.env.GOOGLE_MONTHLY_TEXT_SEARCH_CAP ?? 950),
    google_geocode_cap: Number(process.env.GOOGLE_MONTHLY_GEOCODE_CAP ?? 4900),
    google_details_basic_cap: Number(process.env.GOOGLE_MONTHLY_DETAILS_BASIC_CAP ?? 4900),
    google_details_contact_cap: Number(process.env.GOOGLE_MONTHLY_DETAILS_CONTACT_CAP ?? 950),
    google_max_pages: Number(process.env.GOOGLE_MAX_PAGES_PER_SEARCH ?? (freeTier ? 1 : 3)) || 1,
  };
}

/** Lidas uma vez por requisição. Sem service role configurada, usa só os padrões. */
export const getSettings = cache(async (): Promise<PlatformSettings> => {
  const defaults = envDefaults();
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return defaults;
  try {
    const { data, error } = await createAdminClient().from("app_settings").select("key, value");
    if (error) throw error;
    const merged = { ...defaults } as Record<string, unknown>;
    for (const row of data ?? []) {
      if (!(SETTING_KEYS as readonly string[]).includes(row.key)) continue;
      const fallback = merged[row.key];
      // Só aceita valores do mesmo tipo do padrão (evita quebrar o app com um valor malformado).
      if (typeof row.value === typeof fallback && row.value !== null) merged[row.key] = row.value;
    }
    const s = merged as PlatformSettings;
    s.google_max_pages = Math.min(3, Math.max(1, Math.round(s.google_max_pages)));
    if (s.search_provider !== "google") s.search_provider = "osm";
    return s;
  } catch (err) {
    console.error("[settings] usando padrões:", err);
    return defaults;
  }
});
