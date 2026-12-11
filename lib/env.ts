/**
 * Leitura centralizada das variáveis de ambiente.
 * Variáveis sem o prefixo NEXT_PUBLIC_ nunca chegam ao navegador.
 */

export const publicEnv = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
  siteUrl: (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, ""),
};

export function isSupabaseConfigured(): boolean {
  return Boolean(publicEnv.supabaseUrl && publicEnv.supabaseAnonKey);
}

/** Status de cada integração — usado para mostrar avisos de configuração na interface. */
export function integrationStatus() {
  return {
    supabase: isSupabaseConfigured(),
    googlePlaces: Boolean(process.env.GOOGLE_PLACES_API_KEY),
    googleMaps: Boolean(process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY),
    whatsapp: Boolean(process.env.WHATSAPP_APP_ID && process.env.WHATSAPP_APP_SECRET),
    stripe: Boolean(process.env.STRIPE_SECRET_KEY),
  };
}
