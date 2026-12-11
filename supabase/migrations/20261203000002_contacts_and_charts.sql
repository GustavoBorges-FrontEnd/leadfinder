-- =====================================================================
-- LeadFinder — migration 2: registro de contatos e dados dos gráficos
--
-- Como os dados das empresas (Google) não são guardados, um contato pelo
-- WhatsApp é registrado SEM telefone e SEM texto: só "quando", "de qual
-- pesquisa" e "com qual modelo". Isso basta para os gráficos e relatórios.
-- =====================================================================

alter table public.message_history
  add column if not exists search_id uuid references public.searches (id) on delete set null;

create index if not exists message_history_search_idx on public.message_history (search_id);

-- Garante que um envio manual registrado pelo usuário aponte só para pesquisas e modelos dele.
drop policy if exists "message_history_insert_manual" on public.message_history;
create policy "message_history_insert_manual" on public.message_history
  for insert with check (
    user_id = auth.uid() and channel = 'manual' and direction = 'outbound'
    and (lead_id is null or exists (select 1 from public.leads l where l.id = lead_id and l.user_id = auth.uid()))
    and (search_id is null or exists (select 1 from public.searches s where s.id = search_id and s.user_id = auth.uid()))
    and (template_id is null or exists (select 1 from public.message_templates t where t.id = template_id and t.user_id = auth.uid()))
  );

-- ---------------------------------------------------------------------
-- Indicadores (substitui a versão da migration 1)
-- ---------------------------------------------------------------------
create or replace function public.dashboard_stats()
returns json
language sql
stable
security invoker
set search_path = public
as $$
  select json_build_object(
    'leads_found',     coalesce((select sum(results_count) from public.searches where user_id = auth.uid() and status <> 'failed'), 0),
    'leads_saved',     (select count(*) from public.leads where user_id = auth.uid()),
    'contacts_made',   (select count(*) from public.message_history where user_id = auth.uid() and direction = 'outbound'),
    'replies',         (select count(*) from public.message_history where user_id = auth.uid() and direction = 'inbound'),
    'leads_converted', (select count(*) from public.leads where user_id = auth.uid() and status = 'convertido'),
    'searches_total',  (select count(*) from public.searches where user_id = auth.uid() and status <> 'failed'),
    -- compatibilidade com a versão anterior
    'leads_contacted', (select count(*) from public.message_history where user_id = auth.uid() and direction = 'outbound'),
    'leads_replied',   (select count(*) from public.message_history where user_id = auth.uid() and direction = 'inbound')
  );
$$;

-- ---------------------------------------------------------------------
-- Séries dos gráficos do dashboard (datas no fuso de São Paulo)
-- ---------------------------------------------------------------------
create or replace function public.dashboard_charts(p_days integer default 30)
returns json
language sql
stable
security invoker
set search_path = public
as $$
  with params as (
    select greatest(7, least(coalesce(p_days, 30), 365)) as days,
           (now() at time zone 'America/Sao_Paulo')::date as today
  ),
  days as (
    select generate_series(p.today - (p.days - 1), p.today, interval '1 day')::date as d
    from params p
  ),
  s as (
    select (created_at at time zone 'America/Sao_Paulo')::date as d, segment, city, state, results_count
    from public.searches, params p
    where user_id = auth.uid() and status <> 'failed'
      and (created_at at time zone 'America/Sao_Paulo')::date >= p.today - (p.days - 1)
  ),
  c as (
    select (created_at at time zone 'America/Sao_Paulo')::date as d
    from public.message_history, params p
    where user_id = auth.uid() and direction = 'outbound'
      and (created_at at time zone 'America/Sao_Paulo')::date >= p.today - (p.days - 1)
  ),
  seg as (
    select segment as label, sum(results_count)::int as value
    from s group by segment order by value desc, label limit 8
  ),
  reg as (
    select concat_ws(' – ', coalesce(city, 'Sem cidade'), state) as label, sum(results_count)::int as value
    from s group by city, state order by value desc, label limit 8
  )
  select json_build_object(
    'days', (select days from params),
    'by_day', (
      select coalesce(json_agg(json_build_object(
        'date', days.d,
        'found', coalesce((select sum(results_count) from s where s.d = days.d), 0),
        'searches', (select count(*) from s where s.d = days.d),
        'contacts', (select count(*) from c where c.d = days.d)
      ) order by days.d), '[]'::json)
      from days
    ),
    'by_segment', (select coalesce(json_agg(json_build_object('label', label, 'value', value)), '[]'::json) from seg),
    'by_region',  (select coalesce(json_agg(json_build_object('label', label, 'value', value)), '[]'::json) from reg)
  );
$$;

grant execute on function public.dashboard_charts(integer) to authenticated;

-- ---------------------------------------------------------------------
-- Atividade recente: pesquisas + contatos, intercalados por data
-- ---------------------------------------------------------------------
create or replace function public.recent_activity(p_limit integer default 8)
returns table (kind text, at timestamptz, title text, detail text)
language sql
stable
security invoker
set search_path = public
as $$
  (
    select 'search'::text, s.created_at, s.segment,
           coalesce(nullif(concat_ws(', ', s.neighborhood, s.city, s.state), ''), 'Região não informada') || ' · ' || s.results_count || ' encontradas'
    from public.searches s
    where s.user_id = auth.uid() and s.status <> 'failed'
    union all
    select 'contact'::text, m.created_at, 'Contato pelo WhatsApp',
           coalesce((select s2.segment || ' · ' || coalesce(s2.city, '') from public.searches s2 where s2.id = m.search_id), 'Envio manual')
    from public.message_history m
    where m.user_id = auth.uid() and m.direction = 'outbound'
  )
  order by 2 desc
  limit least(greatest(coalesce(p_limit, 8), 1), 50);
$$;

grant execute on function public.recent_activity(integer) to authenticated;

-- ---------------------------------------------------------------------
-- Histórico para relatórios: cada pesquisa com seus contatos
-- ---------------------------------------------------------------------
create or replace view public.search_report
with (security_invoker = true)
as
select
  s.id,
  s.user_id,
  s.created_at,
  s.segment,
  s.country,
  s.state,
  s.city,
  s.neighborhood,
  s.radius_km,
  s.filters,
  s.status,
  s.results_count,
  (select count(*) from public.message_history m where m.search_id = s.id and m.direction = 'outbound')::int as contacts_count
from public.searches s;

grant select on public.search_report to authenticated;
