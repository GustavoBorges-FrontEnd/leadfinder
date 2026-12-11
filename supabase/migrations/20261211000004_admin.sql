-- =====================================================================
-- LeadFinder — migration 4: painel administrativo
--
-- As funções admin_* leem dados de TODOS os usuários, por isso:
--   * são security definer (ignoram o RLS) e
--   * só a service role pode executá-las (revoke de public/anon/authenticated).
-- O backend chama essas funções somente depois de checar que quem pediu é admin.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Configurações da plataforma (chave/valor)
-- ---------------------------------------------------------------------
create table if not exists public.app_settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now(),
  updated_by  uuid references auth.users (id) on delete set null
);

alter table public.app_settings enable row level security;

-- Usuários logados podem LER (o aviso global aparece para todos); escrita só pela service role.
drop policy if exists "app_settings_read" on public.app_settings;
create policy "app_settings_read" on public.app_settings for select to authenticated using (true);

insert into public.app_settings (key, value) values
  ('signup_enabled',  'true'::jsonb),
  ('default_plan_id', '"basico"'::jsonb),
  ('announcement',    '""'::jsonb)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- Lista de usuários com plano, uso e último acesso
-- ---------------------------------------------------------------------
create or replace function public.admin_users(
  p_search text default null,
  p_filter text default 'todos',      -- todos | bloqueados | admins
  p_limit  integer default 25,
  p_offset integer default 0
)
returns table (
  id uuid,
  email text,
  full_name text,
  company_name text,
  role text,
  is_blocked boolean,
  blocked_reason text,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  plan_id text,
  subscription_status text,
  subscription_provider text,
  searches_month bigint,
  leads_count bigint,
  contacts_count bigint,
  total_count bigint
)
language sql
stable
security definer
set search_path = public
as $$
  with base as (
    select p.*, u.last_sign_in_at
    from public.users_profiles p
    join auth.users u on u.id = p.id
    where (p_search is null or p_search = ''
           or p.email ilike '%' || p_search || '%'
           or p.full_name ilike '%' || p_search || '%'
           or p.company_name ilike '%' || p_search || '%')
      and (coalesce(p_filter, 'todos') = 'todos'
           or (p_filter = 'bloqueados' and p.is_blocked)
           or (p_filter = 'admins' and p.role = 'admin'))
  )
  select
    b.id, b.email, b.full_name, b.company_name, b.role, b.is_blocked, b.blocked_reason, b.created_at, b.last_sign_in_at,
    s.plan_id, s.status, s.provider,
    (select count(*) from public.searches x where x.user_id = b.id and x.status <> 'failed'
       and x.created_at >= date_trunc('month', now())),
    (select count(*) from public.leads l where l.user_id = b.id),
    (select count(*) from public.message_history m where m.user_id = b.id and m.direction = 'outbound'),
    count(*) over ()
  from base b
  left join lateral (
    select plan_id, status, provider from public.subscriptions
    where user_id = b.id and status in ('active', 'trialing')
    order by created_at desc limit 1
  ) s on true
  order by b.created_at desc
  limit least(greatest(coalesce(p_limit, 25), 1), 200)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

-- ---------------------------------------------------------------------
-- Indicadores gerais
-- ---------------------------------------------------------------------
create or replace function public.admin_overview(p_days integer default 30)
returns json
language sql
stable
security definer
set search_path = public
as $$
  with params as (
    select greatest(7, least(coalesce(p_days, 30), 365)) as days,
           (now() at time zone 'America/Sao_Paulo')::date as today
  ),
  days as (
    select generate_series(p.today - (p.days - 1), p.today, interval '1 day')::date as d from params p
  )
  select json_build_object(
    'users_total',     (select count(*) from public.users_profiles),
    'users_new',       (select count(*) from public.users_profiles, params p where created_at >= now() - make_interval(days => p.days)),
    'users_active',    (select count(*) from auth.users, params p where last_sign_in_at >= now() - make_interval(days => p.days)),
    'users_blocked',   (select count(*) from public.users_profiles where is_blocked),
    'admins',          (select count(*) from public.users_profiles where role = 'admin'),
    'subscriptions_active', (select count(*) from public.subscriptions where status in ('active', 'trialing')),
    'by_plan', (
      select coalesce(json_agg(json_build_object('plan_id', pl.id, 'name', pl.name, 'count', coalesce(c.n, 0)) order by pl.sort_order), '[]'::json)
      from public.plans pl
      left join (
        select plan_id, count(distinct user_id) as n from public.subscriptions
        where status in ('active', 'trialing') group by plan_id
      ) c on c.plan_id = pl.id
    ),
    'searches_month',  (select count(*) from public.searches where status <> 'failed' and created_at >= date_trunc('month', now())),
    'searches_failed_month', (select count(*) from public.searches where status = 'failed' and created_at >= date_trunc('month', now())),
    'leads_found_month', (select coalesce(sum(results_count), 0) from public.searches where status <> 'failed' and created_at >= date_trunc('month', now())),
    'leads_saved',     (select count(*) from public.leads),
    'contacts_month',  (select count(*) from public.message_history where direction = 'outbound' and created_at >= date_trunc('month', now())),
    'quota_blocked_month', (select count(*) from public.usage_logs where action = 'quota_blocked' and created_at >= date_trunc('month', now())),
    'by_day', (
      select coalesce(json_agg(json_build_object(
        'date', d,
        'signups',  (select count(*) from public.users_profiles where (created_at at time zone 'America/Sao_Paulo')::date = d),
        'searches', (select count(*) from public.searches where status <> 'failed' and (created_at at time zone 'America/Sao_Paulo')::date = d)
      ) order by d), '[]'::json)
      from days
    )
  );
$$;

-- ---------------------------------------------------------------------
-- Uso das APIs externas
-- ---------------------------------------------------------------------
create or replace function public.admin_api_usage(p_days integer default 30)
returns json
language sql
stable
security definer
set search_path = public
as $$
  with params as (
    select greatest(7, least(coalesce(p_days, 30), 365)) as days,
           (now() at time zone 'America/Sao_Paulo')::date as today
  ),
  days as (
    select generate_series(p.today - (p.days - 1), p.today, interval '1 day')::date as d from params p
  ),
  google as (
    select (created_at at time zone 'America/Sao_Paulo')::date as d, action, quantity, user_id
    from public.usage_logs, params p
    where action like 'places_%' and created_at >= (p.today - (p.days - 1))::timestamp at time zone 'America/Sao_Paulo'
  )
  select json_build_object(
    'by_day', (
      select coalesce(json_agg(json_build_object(
        'date', days.d,
        'calls', coalesce((select sum(quantity) from google g where g.d = days.d), 0)
      ) order by days.d), '[]'::json)
      from days
    ),
    'by_action', (
      select coalesce(json_agg(json_build_object('action', action, 'calls', calls) order by calls desc), '[]'::json)
      from (select action, sum(quantity)::bigint as calls from google group by action) t
    ),
    'top_users', (
      select coalesce(json_agg(json_build_object('user_id', t.user_id, 'email', p.email, 'calls', t.calls) order by t.calls desc), '[]'::json)
      from (select user_id, sum(quantity)::bigint as calls from google where user_id is not null group by user_id order by 2 desc limit 10) t
      left join public.users_profiles p on p.id = t.user_id
    ),
    'quota_blocked', (
      select coalesce(json_agg(json_build_object('at', l.created_at, 'email', p.email, 'kind', l.metadata ->> 'kind') order by l.created_at desc), '[]'::json)
      from (select * from public.usage_logs where action = 'quota_blocked' order by created_at desc limit 20) l
      left join public.users_profiles p on p.id = l.user_id
    ),
    'admin_actions', (
      select coalesce(json_agg(json_build_object('at', l.created_at, 'email', p.email, 'action', l.action, 'metadata', l.metadata) order by l.created_at desc), '[]'::json)
      from (select * from public.usage_logs where action like 'admin_%' order by created_at desc limit 30) l
      left join public.users_profiles p on p.id = l.user_id
    )
  );
$$;

revoke execute on function public.admin_users(text, text, integer, integer) from public, anon, authenticated;
revoke execute on function public.admin_overview(integer) from public, anon, authenticated;
revoke execute on function public.admin_api_usage(integer) from public, anon, authenticated;
grant execute on function public.admin_users(text, text, integer, integer) to service_role;
grant execute on function public.admin_overview(integer) to service_role;
grant execute on function public.admin_api_usage(integer) to service_role;
grant execute on function public.usage_sum(text, timestamptz) to service_role;
