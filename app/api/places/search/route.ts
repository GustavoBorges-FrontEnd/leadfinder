import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { geocodeRegion, isPlacesConfigured, PlacesError, textSearch } from "@/lib/places";
import { getMonthlySearchCount, getUserPlan, isRateLimited } from "@/lib/plans";
import { FREE_TIER_ADMIN_MESSAGE, GENERIC_UNAVAILABLE_MESSAGE, hasFreeQuota, maxPagesPerSearch } from "@/lib/google-quota";
import { geocodeArea, OsmError, searchOsm } from "@/lib/osm";
import { getSettings } from "@/lib/settings";
import { applyFilters, COUNTRIES, SEGMENTS, type SearchFilters, type SearchResponse } from "@/lib/leads/shared";

export const dynamic = "force-dynamic";
// A busca no OpenStreetMap pode precisar de novas tentativas: dá até 60 s à função (máximo do plano Hobby).
export const maxDuration = 60;

const optionalNumber = (min: number, max: number) =>
  z.preprocess((v) => (v === "" || v === null || v === undefined ? null : Number(v)), z.number().min(min).max(max).nullable());

const filtersSchema = z.object({
  withPhone: z.boolean().default(false),
  withWebsite: z.boolean().default(false),
  withoutWebsite: z.boolean().default(false),
  withAddress: z.boolean().default(false),
  withReviews: z.boolean().default(false),
  minReviews: optionalNumber(0, 1_000_000).default(null),
  maxReviews: optionalNumber(0, 1_000_000).default(null),
  minRating: optionalNumber(0, 5).default(null),
});

const startSchema = z.object({
  action: z.literal("start"),
  segment: z.enum(SEGMENTS.map((s) => s.value) as [string, ...string[]]),
  customSegment: z.string().trim().max(80).optional().default(""),
  country: z.enum(COUNTRIES.map((c) => c.value) as [string, ...string[]]),
  state: z.string().trim().max(60).optional().default(""),
  city: z.string().trim().min(2, "Informe a cidade.").max(80),
  neighborhood: z.string().trim().max(80).optional().default(""),
  radiusKm: optionalNumber(1, 50).default(null),
  filters: filtersSchema,
});

const nextSchema = z.object({
  action: z.literal("next"),
  searchId: z.string().uuid(),
  pageToken: z.string().min(1).max(2000),
  page: z.number().int().min(2).max(3),
});

/**
 * Cota gratuita esgotada. O cliente recebe só um erro genérico (sem motivo, sem código na resposta);
 * o administrador vê a explicação. Fica registrado em usage_logs para o painel admin.
 */
async function quotaBlocked(admin: ReturnType<typeof createAdminClient>, userId: string, isAdmin: boolean) {
  await admin.from("usage_logs").insert({ user_id: userId, action: "quota_blocked", metadata: {} });
  return fail(isAdmin ? FREE_TIER_ADMIN_MESSAGE : GENERIC_UNAVAILABLE_MESSAGE, 503);
}

const bodySchema = z.discriminatedUnion("action", [startSchema, nextSchema]);

function fail(message: string, status: number, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error: message, ...extra }, { status });
}

export async function POST(request: NextRequest) {
  // 1. Autenticação
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return fail("Sessão expirada. Entre novamente.", 401);

  const { data: profile } = await supabase.from("users_profiles").select("is_blocked, role").eq("id", user.id).single();
  if (profile?.is_blocked) return fail("Conta bloqueada.", 403);
  const isAdmin = profile?.role === "admin";

  // 2. Integrações
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return fail("SUPABASE_SERVICE_ROLE_KEY não configurada no servidor.", 503, { code: "not_configured" });

  // 3. Validação
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Dados inválidos.", 400);
  }
  const body = parsed.data;

  // 4. Rate limit
  if (await isRateLimited(user.id)) return fail("Muitas consultas seguidas. Aguarde um minuto.", 429);

  const admin = createAdminClient();
  const plan = await getUserPlan(user.id);
  const { search_provider } = await getSettings();

  // ---------------------------------------------------------------- OpenStreetMap (padrão, gratuito)
  if (search_provider === "osm") {
    if (body.action !== "start") return fail("Esta pesquisa já foi concluída.", 409);
    const used = await getMonthlySearchCount(user.id);
    if (used >= plan.monthly_search_limit) {
      return fail(`Você atingiu o limite de ${plan.monthly_search_limit} pesquisas do plano ${plan.name} neste mês.`, 402, { code: "plan_limit" });
    }
    const filters: SearchFilters = { ...body.filters, withReviews: false, minReviews: null, maxReviews: null, minRating: null };
    const segment = SEGMENTS.find((s) => s.value === body.segment)!;
    if (body.segment === "outro" && !body.customSegment) return fail("Descreva o segmento que deseja pesquisar.", 400);
    const country = COUNTRIES.find((c) => c.value === body.country)!;
    const region = [body.neighborhood, body.city, body.state, country.name].filter(Boolean).join(", ");

    try {
      await admin.from("usage_logs").insert({ user_id: user.id, action: "osm_geocode", metadata: { region } });
      const area = await geocodeArea(region, country.value);
      if (!area) return fail("Não encontramos essa região no mapa. Confira cidade e bairro.", 422);

      // Bairro sem raio: busca num raio de 2 km em volta do bairro quando ele é só um ponto no mapa.
      const radiusKm = body.radiusKm ?? (body.neighborhood && area.areaId == null ? 2 : null);
      await admin.from("usage_logs").insert({ user_id: user.id, action: "osm_search", metadata: { region, segment: body.segment } });
      const result = await searchOsm({ segment: body.segment, customText: body.customSegment, area, radiusKm });
      const places = applyFilters(result.places, filters, radiusKm);

      const { data: search, error: insertError } = await admin
        .from("searches")
        .insert({
          user_id: user.id,
          segment: body.segment === "outro" ? body.customSegment : segment.label,
          query_text: `osm: ${body.segment === "outro" ? body.customSegment : segment.label} em ${region}`,
          country: country.value,
          state: body.state || null,
          city: body.city,
          neighborhood: body.neighborhood || null,
          radius_km: radiusKm,
          center_lat: area.lat,
          center_lng: area.lng,
          filters: { ...filters, provider: "osm" },
          status: "completed",
          results_count: places.length,
          completed_at: new Date().toISOString(),
        })
        .select("id")
        .single();
      if (insertError || !search) throw new Error(insertError?.message ?? "Falha ao registrar a pesquisa.");
      await admin.from("usage_logs").insert({ user_id: user.id, action: "search", metadata: { search_id: search.id, provider: "osm" } });

      const response: SearchResponse = {
        searchId: search.id,
        places,
        fetched: result.fetched,
        nextPageToken: null,
        page: 1,
        usage: { used: used + 1, limit: plan.monthly_search_limit },
      };
      return NextResponse.json(response);
    } catch (err) {
      if (err instanceof OsmError) return fail(err.message, err.status);
      console.error("[api/places/search osm]", err);
      return fail("Erro inesperado ao pesquisar. Tente novamente.", 500);
    }
  }

  // ---------------------------------------------------------------- Google Places
  if (!isPlacesConfigured()) {
    return fail(isAdmin ? "A integração com o Google Places ainda não foi configurada." : GENERIC_UNAVAILABLE_MESSAGE, 503);
  }

  try {
    if (body.action === "start") {
      // 5. Limite mensal do plano (controlado aqui no backend)
      const used = await getMonthlySearchCount(user.id);
      if (used >= plan.monthly_search_limit) {
        return fail(`Você atingiu o limite de ${plan.monthly_search_limit} pesquisas do plano ${plan.name} neste mês.`, 402, {
          code: "plan_limit",
        });
      }

      // Faixa gratuita do Google (conta inteira) — checada antes de gastar qualquer chamada.
      if (!(await hasFreeQuota("places_text_search")) || (body.radiusKm && !(await hasFreeQuota("places_geocode")))) {
        return quotaBlocked(admin, user.id, isAdmin);
      }

      const filters: SearchFilters = { ...body.filters };
      if (!plan.advanced_filters) {
        // Filtros de avaliação são exclusivos dos planos Profissional e Premium.
        if (filters.withReviews || filters.minReviews != null || filters.maxReviews != null || filters.minRating != null) {
          return fail(`Filtros de avaliação não estão disponíveis no plano ${plan.name}.`, 403, { code: "plan_feature" });
        }
      }
      if (filters.minReviews != null && filters.maxReviews != null && filters.minReviews > filters.maxReviews) {
        return fail("A quantidade mínima de avaliações é maior que a máxima.", 400);
      }

      const segment = SEGMENTS.find((s) => s.value === body.segment)!;
      const segmentText = body.segment === "outro" ? body.customSegment : segment.query;
      if (!segmentText) return fail("Descreva o segmento que deseja pesquisar.", 400);

      const country = COUNTRIES.find((c) => c.value === body.country)!;
      const region = [body.neighborhood, body.city, body.state, country.name].filter(Boolean).join(", ");
      const textQuery = `${segmentText} em ${region}`;

      // Centro da região — só quando há raio, para não gastar uma chamada à toa.
      let center: { lat: number; lng: number } | null = null;
      if (body.radiusKm) {
        center = await geocodeRegion(region, country.value);
        await admin.from("usage_logs").insert({ user_id: user.id, action: "places_geocode", metadata: { region } });
        if (!center) return fail("Não encontramos essa região no mapa. Confira cidade e bairro.", 422);
      }

      // Registro da pesquisa (apenas os parâmetros digitados pelo usuário — nenhum dado do Google).
      const { data: search, error: insertError } = await admin
        .from("searches")
        .insert({
          user_id: user.id,
          segment: body.segment === "outro" ? body.customSegment : segment.label,
          query_text: textQuery,
          country: country.value,
          state: body.state || null,
          city: body.city,
          neighborhood: body.neighborhood || null,
          radius_km: body.radiusKm,
          center_lat: center?.lat ?? null,
          center_lng: center?.lng ?? null,
          filters,
          status: "running",
        })
        .select("id")
        .single();
      if (insertError || !search) throw new Error(insertError?.message ?? "Falha ao registrar a pesquisa.");

      let result: Awaited<ReturnType<typeof textSearch>>;
      try {
        result = await textSearch({
          textQuery,
          regionCode: country.value,
          center,
          radiusKm: body.radiusKm,
          minRating: filters.minRating,
        });
      } catch (err) {
        // Pesquisa que falhou não conta no limite do plano (ver getMonthlySearchCount).
        await admin
          .from("searches")
          .update({ status: "failed", error_message: err instanceof Error ? err.message : "erro", completed_at: new Date().toISOString() })
          .eq("id", search.id);
        throw err;
      }
      const places = applyFilters(result.places, filters, body.radiusKm);
      if ((await maxPagesPerSearch()) <= 1) result.nextPageToken = null;

      await Promise.all([
        admin.from("usage_logs").insert([
          { user_id: user.id, action: "search", metadata: { search_id: search.id } },
          { user_id: user.id, action: "places_text_search", metadata: { search_id: search.id, page: 1 } },
        ]),
        admin
          .from("searches")
          .update({
            results_count: places.length,
            ...(result.nextPageToken ? {} : { status: "completed", completed_at: new Date().toISOString() }),
          })
          .eq("id", search.id),
      ]);

      const response: SearchResponse = {
        searchId: search.id,
        places,
        fetched: result.fetched,
        nextPageToken: result.nextPageToken,
        page: 1,
        usage: { used: used + 1, limit: plan.monthly_search_limit },
      };
      return NextResponse.json(response);
    }

    // ---- Próximas páginas da mesma pesquisa (não consomem nova pesquisa do plano)
    const { data: search } = await admin
      .from("searches")
      .select("id, user_id, query_text, country, radius_km, center_lat, center_lng, filters, status, results_count, created_at")
      .eq("id", body.searchId)
      .single();

    if (!search || search.user_id !== user.id) return fail("Pesquisa não encontrada.", 404);
    const ageMinutes = (Date.now() - new Date(search.created_at).getTime()) / 60000;
    if (search.status !== "running" || ageMinutes > 15) return fail("Esta pesquisa já foi encerrada. Faça uma nova busca.", 409);
    if (body.page > (await maxPagesPerSearch())) return fail("Limite de páginas por pesquisa atingido.", 400);
    if (!(await hasFreeQuota("places_text_search"))) {
      await admin.from("searches").update({ status: "completed", completed_at: new Date().toISOString() }).eq("id", search.id);
      return quotaBlocked(admin, user.id, isAdmin);
    }

    const filters = search.filters as SearchFilters;
    const center = search.center_lat != null ? { lat: search.center_lat, lng: search.center_lng } : null;
    const radiusKm = search.radius_km != null ? Number(search.radius_km) : null;

    const result = await textSearch({
      textQuery: search.query_text,
      regionCode: search.country,
      center,
      radiusKm,
      minRating: filters.minRating,
      pageToken: body.pageToken,
    });
    const places = applyFilters(result.places, filters, radiusKm);
    const done = !result.nextPageToken || body.page >= (await maxPagesPerSearch());

    await Promise.all([
      admin.from("usage_logs").insert({ user_id: user.id, action: "places_text_search", metadata: { search_id: search.id, page: body.page } }),
      admin
        .from("searches")
        .update({
          results_count: search.results_count + places.length,
          ...(done ? { status: "completed", completed_at: new Date().toISOString() } : {}),
        })
        .eq("id", search.id),
    ]);

    const used = await getMonthlySearchCount(user.id);
    const response: SearchResponse = {
      searchId: search.id,
      places,
      fetched: result.fetched,
      nextPageToken: done ? null : result.nextPageToken,
      page: body.page,
      usage: { used, limit: plan.monthly_search_limit },
    };
    return NextResponse.json(response);
  } catch (err) {
    // 429 do Google = cota esgotada do lado deles: para o cliente, erro genérico.
    if (err instanceof PlacesError && err.status === 429) return quotaBlocked(admin, user.id, isAdmin);
    if (err instanceof PlacesError) return fail(isAdmin ? err.message : GENERIC_UNAVAILABLE_MESSAGE, err.status);
    console.error("[api/places/search]", err);
    return fail("Erro inesperado ao pesquisar. Tente novamente.", 500);
  }
}
