import "server-only";
import type { createClient } from "@/lib/supabase/server";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;
import { LEAD_COLUMNS, SORTS, likeTerm, type LeadFilters } from "@/lib/leads/crm";

/**
 * Consulta de Meus Leads com filtros. A busca de texto procura nos campos do PRÓPRIO
 * usuário (identificação, contato, segmento, cidade) — o nome do Google não fica no banco.
 */
export function leadsQuery(supabase: ServerSupabase, f: LeadFilters, opts: { count?: boolean } = {}) {
  let q = supabase.from("leads").select(LEAD_COLUMNS, opts.count ? { count: "exact" } : undefined);
  if (f.status) q = q.eq("status", f.status);
  if (f.segmento) q = q.eq("segment", f.segmento);
  if (f.cidade) q = q.eq("city", f.cidade);
  if (f.q) {
    const t = likeTerm(f.q);
    q = q.or(
      ["name", "label", "contact_name", "contact_phone", "contact_email", "segment", "city", "neighborhood"].map((c) => `${c}.ilike.${t}`).join(","),
    );
  }
  const sort = SORTS.find((s) => s.value === f.ordem) ?? SORTS[0];
  q = q.order(sort.column, { ascending: sort.ascending, nullsFirst: false }).order("found_at", { ascending: false });
  return q;
}
