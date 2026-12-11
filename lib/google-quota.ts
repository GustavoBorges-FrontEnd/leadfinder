import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/settings";

/**
 * Trava da faixa gratuita do Google Maps Platform.
 *
 * O Google dá, por mês e por conta de faturamento, uma quantidade de chamadas sem custo
 * para cada SKU. O LeadFinder usa:
 *   - Text Search Enterprise (busca com telefone, site e avaliações) → 1.000 grátis/mês
 *   - Text Search Pro (localizar o centro do raio)                    → 5.000 grátis/mês
 *   - Place Details Pro (nome/endereço em Meus Leads)                 → 5.000 grátis/mês
 *   - Place Details Enterprise (telefone/site em Meus Leads)          → 1.000 grátis/mês
 * Esses números são da conta INTEIRA (todos os usuários somados), não por usuário.
 *
 * Com a trava ligada (padrão), o backend soma as chamadas do mês em usage_logs e para de
 * chamar o Google antes do limite. Os limites são editáveis no painel do administrador
 * (Configurações); sem valor lá, valem as variáveis de ambiente.
 */

export type QuotaAction = "places_text_search" | "places_geocode" | "places_details_basic" | "places_details_contact";

export async function freeTierOnly() {
  return (await getSettings()).google_free_tier_only;
}

async function caps(): Promise<Record<QuotaAction, number>> {
  const s = await getSettings();
  return {
    places_text_search: s.google_text_search_cap,
    places_geocode: s.google_geocode_cap,
    places_details_basic: s.google_details_basic_cap,
    places_details_contact: s.google_details_contact_cap,
  };
}

/** Páginas por pesquisa (1 a 3). Menos páginas = mais pesquisas dentro da faixa gratuita. */
export async function maxPagesPerSearch() {
  return (await getSettings()).google_max_pages;
}

function startOfMonthUTC() {
  // O Google fecha o ciclo de uso pelo mês do calendário (horário do Pacífico); a margem dos limites cobre a diferença.
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString();
}

/** Soma de chamadas do mês (coluna quantity de usage_logs) — uma linha pode valer várias chamadas. */
export async function monthlyGoogleUsage(action: QuotaAction): Promise<number> {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("usage_sum", { p_action: action, p_since: startOfMonthUTC() });
  if (error) throw new Error(`Falha ao consultar o consumo do Google: ${error.message}`);
  return Number(data ?? 0);
}

/** Retorna true se ainda há chamadas gratuitas disponíveis (ou se a trava está desligada). */
export async function hasFreeQuota(action: QuotaAction, needed = 1): Promise<boolean> {
  if (!(await freeTierOnly())) return true;
  const [used, c] = await Promise.all([monthlyGoogleUsage(action), caps()]);
  return used + needed <= c[action];
}

export async function freeQuotaStatus() {
  const c = await caps();
  const [text, geo, basic, contact, enabled] = await Promise.all([
    monthlyGoogleUsage("places_text_search"),
    monthlyGoogleUsage("places_geocode"),
    monthlyGoogleUsage("places_details_basic"),
    monthlyGoogleUsage("places_details_contact"),
    freeTierOnly(),
  ]);
  return {
    enabled,
    textSearch: { used: text, cap: c.places_text_search },
    geocode: { used: geo, cap: c.places_geocode },
    detailsBasic: { used: basic, cap: c.places_details_basic },
    detailsContact: { used: contact, cap: c.places_details_contact },
  };
}

/** Mensagem mostrada ao CLIENTE: genérica de propósito, não revela o motivo. */
export const GENERIC_UNAVAILABLE_MESSAGE = "Não foi possível concluir a pesquisa agora. Tente novamente mais tarde.";

/** Mensagem mostrada só ao ADMINISTRADOR da plataforma. */
export const FREE_TIER_ADMIN_MESSAGE =
  "[Admin] Cota gratuita mensal do Google atingida — os clientes estão recebendo um erro genérico. As buscas voltam no próximo mês, ou ajuste os limites em Administração › Configurações.";
