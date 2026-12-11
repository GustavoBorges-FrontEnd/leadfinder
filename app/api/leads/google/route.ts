import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isPlacesConfigured, PlacesError, placeBasic, placeContact } from "@/lib/places";
import { isRateLimited } from "@/lib/plans";
import { FREE_TIER_ADMIN_MESSAGE, GENERIC_UNAVAILABLE_MESSAGE, hasFreeQuota } from "@/lib/google-quota";

export const dynamic = "force-dynamic";

/**
 * Busca no Google, na hora, os dados de exibição dos leads salvos.
 * Nada do que volta daqui é gravado no banco (termos do Google Maps Platform).
 *   kind "basic"   → nome, categoria, endereço, link do Maps (SKU Pro) — até 20 leads por chamada
 *   kind "contact" → telefone, site, nota e avaliações (SKU Enterprise) — 1 lead por chamada
 */
const bodySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("basic"), leadIds: z.array(z.string().uuid()).min(1).max(20) }),
  z.object({ kind: z.literal("contact"), leadIds: z.array(z.string().uuid()).length(1) }),
]);

const GENERIC = "Não foi possível carregar os dados agora. Tente novamente mais tarde.";

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sessão expirada." }, { status: 401 });

  const { data: profile } = await supabase.from("users_profiles").select("is_blocked, role").eq("id", user.id).single();
  if (profile?.is_blocked) return NextResponse.json({ error: "Conta bloqueada." }, { status: 403 });
  const isAdmin = profile?.role === "admin";

  if (!isPlacesConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: isAdmin ? "GOOGLE_PLACES_API_KEY ou SUPABASE_SERVICE_ROLE_KEY não configurada." : GENERIC, code: "not_configured" }, { status: 503 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  const body = parsed.data;

  if (await isRateLimited(user.id, 30)) return NextResponse.json({ error: "Muitas consultas seguidas. Aguarde um minuto." }, { status: 429 });

  // O RLS garante que só voltam leads do próprio usuário.
  const { data: leads } = await supabase.from("leads").select("id, place_id").in("id", body.leadIds).not("place_id", "is", null);
  const targets = (leads ?? []) as { id: string; place_id: string }[];
  if (targets.length === 0) return NextResponse.json({ items: [] });

  const action = body.kind === "basic" ? "places_details_basic" : "places_details_contact";
  const admin = createAdminClient();

  if (!(await hasFreeQuota(action, targets.length))) {
    await admin.from("usage_logs").insert({ user_id: user.id, action: "quota_blocked", metadata: { kind: body.kind } });
    return NextResponse.json({ error: isAdmin ? FREE_TIER_ADMIN_MESSAGE : GENERIC_UNAVAILABLE_MESSAGE }, { status: 503 });
  }

  // Registra o consumo antes de chamar, para a trava contar mesmo se alguma chamada falhar.
  await admin.from("usage_logs").insert({ user_id: user.id, action, quantity: targets.length, metadata: { kind: body.kind } });

  try {
    const fetcher = body.kind === "basic" ? placeBasic : placeContact;
    const results = await Promise.all(
      targets.map(async (t) => {
        const data = await fetcher(t.place_id);
        return { leadId: t.id, found: Boolean(data), data };
      }),
    );
    return NextResponse.json({ items: results }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof PlacesError && err.status === 429) {
      return NextResponse.json({ error: isAdmin ? FREE_TIER_ADMIN_MESSAGE : GENERIC_UNAVAILABLE_MESSAGE }, { status: 503 });
    }
    console.error("[api/leads/google]", err);
    return NextResponse.json({ error: isAdmin && err instanceof Error ? err.message : GENERIC }, { status: 502 });
  }
}
