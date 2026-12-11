"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getUserPlan } from "@/lib/plans";
import { LEAD_STATUSES } from "@/types";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const uuid = z.string().uuid();
const ids = z.array(uuid).min(1).max(500);
const statusSchema = z.enum(LEAD_STATUSES.map((s) => s.value) as [string, ...string[]]);

async function ctx() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

async function hasFullCrm(userId: string) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return true;
  const plan = await getUserPlan(userId).catch(() => null);
  return plan ? plan.full_crm : true;
}

function refresh() {
  revalidatePath("/meus-leads");
  revalidatePath("/dashboard");
}

// ---------------------------------------------------------------- Salvar a partir da busca

const opt = (max: number) => z.string().trim().max(max).nullable().optional();
const savePlaceSchema = z.object({
  id: z.string().regex(/^(osm:(node|way|relation)\/\d+|[A-Za-z0-9_-]{10,400})$/),
  name: opt(200),
  category: opt(120),
  phone: opt(60),
  phoneIntl: opt(20),
  address: opt(400),
  neighborhood: opt(120),
  city: opt(120),
  state: opt(60),
  website: opt(400),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
});
export type SavePlace = z.input<typeof savePlaceSchema>;

/**
 * Salva leads vindos de uma pesquisa.
 *   - OpenStreetMap (id "osm:..."): guarda nome, telefone, endereço e site — a licença ODbL permite.
 *   - Google (Place ID): guarda SÓ o Place ID, como exigem os termos do Google.
 * Em ambos, guarda os parâmetros da pesquisa de origem. Duplicados na conta são ignorados.
 */
export async function saveLeadsAction(searchId: string | null, places: SavePlace[]): Promise<Result<{ saved: number; duplicates: number }>> {
  const parsed = z.array(savePlaceSchema).min(1).max(1000).safeParse(places);
  if (!parsed.success) return { ok: false, error: "Seleção inválida." };
  const { supabase, user } = await ctx();
  if (!user) return { ok: false, error: "Sessão expirada." };

  let origin: { segment: string; city: string | null; state: string | null; neighborhood: string | null; country: string } | null = null;
  if (searchId && uuid.safeParse(searchId).success) {
    const { data } = await supabase.from("searches").select("segment, city, state, neighborhood, country").eq("id", searchId).single();
    origin = data;
  }

  const byId = new Map(parsed.data.map((p) => [p.id, p] as const));
  const unique = [...byId.keys()];
  const { data: existing } = await supabase.from("leads").select("place_id").in("place_id", unique);
  const already = new Set((existing ?? []).map((e) => e.place_id as string));
  const fresh = unique.filter((p) => !already.has(p));

  if (fresh.length > 0) {
    const { error } = await supabase.from("leads").insert(
      fresh.map((place_id) => {
        const p = byId.get(place_id)!;
        const base = {
          user_id: user.id,
          search_id: origin ? searchId : null,
          place_id,
          segment: origin?.segment ?? null,
          city: origin?.city ?? null,
          state: origin?.state ?? null,
          neighborhood: origin?.neighborhood ?? null,
          country: origin?.country ?? null,
          status: "novo",
        };
        if (!place_id.startsWith("osm:")) return { ...base, source: "google_places" };
        return {
          ...base,
          source: "openstreetmap",
          name: p.name ?? null,
          category: p.category ?? null,
          phone: p.phone ?? null,
          phone_e164: p.phoneIntl ?? null,
          address: p.address ?? null,
          website: p.website ?? null,
          latitude: p.lat ?? null,
          longitude: p.lng ?? null,
          neighborhood: p.neighborhood ?? origin?.neighborhood ?? null,
          city: p.city ?? origin?.city ?? null,
          state: p.state ?? origin?.state ?? null,
        };
      }),
    );
    if (error) {
      console.error("[saveLeads]", error.message);
      return { ok: false, error: "Não foi possível salvar os leads." };
    }
    if (origin && searchId && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      const admin = createAdminClient();
      const { count } = await admin.from("leads").select("id", { count: "exact", head: true }).eq("search_id", searchId);
      await admin.from("searches").update({ saved_count: count ?? 0 }).eq("id", searchId).eq("user_id", user.id);
    }
  }
  refresh();
  return { ok: true, saved: fresh.length, duplicates: already.size };
}

// ---------------------------------------------------------------- Status, edição, exclusão

export async function updateStatusAction(leadIds: string[], status: string): Promise<Result> {
  const a = ids.safeParse(leadIds);
  const s = statusSchema.safeParse(status);
  if (!a.success || !s.success) return { ok: false, error: "Dados inválidos." };
  const { supabase, user } = await ctx();
  if (!user) return { ok: false, error: "Sessão expirada." };
  // O trigger leads_status_history registra cada mudança automaticamente.
  const { error } = await supabase.from("leads").update({ status: s.data }).in("id", a.data);
  if (error) return { ok: false, error: "Não foi possível alterar o status." };
  refresh();
  return { ok: true };
}

const editSchema = z.object({
  label: z.string().trim().max(120).optional().default(""),
  contactName: z.string().trim().max(120).optional().default(""),
  contactPhone: z
    .string()
    .trim()
    .max(30)
    .regex(/^[\d\s()+-]*$/, "Use apenas números, espaços, parênteses, + e -.")
    .optional()
    .default(""),
  contactEmail: z.union([z.literal(""), z.string().trim().email("E-mail inválido.").max(160)]).optional().default(""),
});

export async function updateLeadAction(
  leadId: string,
  input: z.input<typeof editSchema>,
): Promise<Result | { ok: false; error: string; fieldErrors: Record<string, string[] | undefined> }> {
  if (!uuid.safeParse(leadId).success) return { ok: false, error: "Lead inválido." };
  const parsed = editSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Confira os campos.", fieldErrors: parsed.error.flatten().fieldErrors };
  const { supabase, user } = await ctx();
  if (!user) return { ok: false, error: "Sessão expirada." };
  const d = parsed.data;
  const { error } = await supabase
    .from("leads")
    .update({
      label: d.label || null,
      contact_name: d.contactName || null,
      contact_phone: d.contactPhone || null,
      contact_email: d.contactEmail || null,
    })
    .eq("id", leadId);
  if (error) return { ok: false, error: "Não foi possível salvar." };
  refresh();
  return { ok: true };
}

export async function deleteLeadsAction(leadIds: string[]): Promise<Result<{ deleted: number }>> {
  const a = ids.safeParse(leadIds);
  if (!a.success) return { ok: false, error: "Seleção inválida." };
  const { supabase, user } = await ctx();
  if (!user) return { ok: false, error: "Sessão expirada." };
  const { error, count } = await supabase.from("leads").delete({ count: "exact" }).in("id", a.data);
  if (error) return { ok: false, error: "Não foi possível excluir." };
  refresh();
  return { ok: true, deleted: count ?? 0 };
}

// ---------------------------------------------------------------- Observações e histórico (CRM completo)

export async function addNoteAction(leadId: string, content: string): Promise<Result<{ note: { id: string; content: string; created_at: string } }>> {
  if (!uuid.safeParse(leadId).success) return { ok: false, error: "Lead inválido." };
  const text = content.trim();
  if (!text) return { ok: false, error: "Escreva a observação." };
  if (text.length > 5000) return { ok: false, error: "A observação pode ter até 5.000 caracteres." };
  const { supabase, user } = await ctx();
  if (!user) return { ok: false, error: "Sessão expirada." };
  if (!(await hasFullCrm(user.id))) return { ok: false, error: "Observações fazem parte dos planos Profissional e Premium." };

  const { data, error } = await supabase
    .from("lead_notes")
    .insert({ lead_id: leadId, user_id: user.id, content: text })
    .select("id, content, created_at")
    .single();
  if (error || !data) return { ok: false, error: "Não foi possível salvar a observação." };
  return { ok: true, note: data };
}

export async function deleteNoteAction(noteId: string): Promise<Result> {
  if (!uuid.safeParse(noteId).success) return { ok: false, error: "Observação inválida." };
  const { supabase, user } = await ctx();
  if (!user) return { ok: false, error: "Sessão expirada." };
  const { error } = await supabase.from("lead_notes").delete().eq("id", noteId);
  if (error) return { ok: false, error: "Não foi possível excluir." };
  return { ok: true };
}

export async function getLeadTimelineAction(leadId: string): Promise<
  Result<{
    notes: { id: string; content: string; created_at: string }[];
    history: { from_status: string | null; to_status: string; changed_at: string }[];
    contacts: { created_at: string }[];
    fullCrm: boolean;
  }>
> {
  if (!uuid.safeParse(leadId).success) return { ok: false, error: "Lead inválido." };
  const { supabase, user } = await ctx();
  if (!user) return { ok: false, error: "Sessão expirada." };
  const [notes, history, contacts, fullCrm] = await Promise.all([
    supabase.from("lead_notes").select("id, content, created_at").eq("lead_id", leadId).order("created_at", { ascending: false }),
    supabase.from("lead_status_history").select("from_status, to_status, changed_at").eq("lead_id", leadId).order("changed_at", { ascending: false }),
    supabase.from("message_history").select("created_at").eq("lead_id", leadId).eq("direction", "outbound").order("created_at", { ascending: false }),
    hasFullCrm(user.id),
  ]);
  return {
    ok: true,
    notes: notes.data ?? [],
    history: history.data ?? [],
    contacts: contacts.data ?? [],
    fullCrm,
  };
}

// ---------------------------------------------------------------- Contato

/** Registra a abertura do WhatsApp para um lead salvo e avança o status de "novo/pendente" para "contatado". */
export async function logLeadContactAction(leadId: string, templateId: string | null): Promise<Result> {
  if (!uuid.safeParse(leadId).success) return { ok: false, error: "Lead inválido." };
  const { supabase, user } = await ctx();
  if (!user) return { ok: false, error: "Sessão expirada." };

  const { data: lead } = await supabase.from("leads").select("id, status, search_id").eq("id", leadId).single();
  if (!lead) return { ok: false, error: "Lead não encontrado." };

  await supabase.from("message_history").insert({
    user_id: user.id,
    lead_id: leadId,
    search_id: lead.search_id,
    template_id: templateId && uuid.safeParse(templateId).success ? templateId : null,
    direction: "outbound",
    channel: "manual",
    status: "opened_manual",
  });
  if (lead.status === "novo" || lead.status === "pendente") {
    await supabase.from("leads").update({ status: "contatado" }).eq("id", leadId);
  }
  refresh();
  return { ok: true };
}
