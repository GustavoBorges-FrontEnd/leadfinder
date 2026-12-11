-- =====================================================================
-- LeadFinder — INSTALAÇÃO COMPLETA DO BANCO (todas as migrations, em ordem)
-- Cole este arquivo inteiro no SQL Editor do Supabase e clique em Run.
-- Use em um projeto Supabase só do LeadFinder (as tabelas são criadas do zero).
-- =====================================================================

-- >>>>>>>>>> 20261203000001_initial_schema.sql
-- =====================================================================
-- LeadFinder — schema inicial
-- Rode no SQL Editor do Supabase (ou via `supabase db push`).
-- Todas as tabelas têm RLS: cada usuário só enxerga as próprias linhas.
-- Operações sensíveis (consumo de plano, assinaturas, webhooks) são feitas
-- pelo backend com a service role, que ignora o RLS.
-- =====================================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------
-- Funções utilitárias
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- PLANS — catálogo de planos (leitura pública, escrita só pela service role)
-- ---------------------------------------------------------------------
create table public.plans (
  id                      text primary key,             -- 'basico' | 'profissional' | 'premium'
  name                    text not null,
  description             text,
  price_cents             integer,                      -- definir antes de vender (null = não exibido)
  currency                text not null default 'BRL',
  monthly_search_limit    integer not null,
  max_results_per_search  integer not null default 60,  -- a Places API retorna no máximo 60 por consulta paginada
  advanced_filters        boolean not null default false,
  search_history          boolean not null default false,
  full_crm                boolean not null default false,
  whatsapp_enabled        boolean not null default false,
  advanced_reports        boolean not null default false,
  stripe_price_id         text,
  sort_order              integer not null default 0,
  active                  boolean not null default true,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create trigger plans_updated_at before update on public.plans
  for each row execute function public.set_updated_at();

-- Limites iniciais: AJUSTE conforme sua precificação e o custo da Places API.
insert into public.plans
  (id, name, description, monthly_search_limit, advanced_filters, search_history, full_crm, whatsapp_enabled, advanced_reports, sort_order)
values
  ('basico',       'Básico',       'Busca de empresas, organização de leads e exportação Excel.', 30,  false, false, false, false, false, 1),
  ('profissional', 'Profissional', 'Mais pesquisas, filtros avançados, histórico, CRM completo e WhatsApp.', 150, true, true, true, true, false, 2),
  ('premium',      'Premium',      'Limites superiores, todos os recursos e relatórios avançados.', 500, true, true, true, true, true, 3);

-- ---------------------------------------------------------------------
-- USERS_PROFILES — 1:1 com auth.users
-- ---------------------------------------------------------------------
create table public.users_profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  email         text not null,
  full_name     text,
  company_name  text,
  phone         text,
  avatar_url    text,
  role          text not null default 'user' check (role in ('user', 'admin')),
  is_blocked    boolean not null default false,
  blocked_reason text,
  terms_accepted_at timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create trigger users_profiles_updated_at before update on public.users_profiles
  for each row execute function public.set_updated_at();

-- Cria o perfil automaticamente quando alguém se cadastra.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.users_profiles (id, email, full_name, terms_accepted_at)
  values (
    new.id,
    new.email,
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    case when (new.raw_user_meta_data ->> 'terms_accepted') = 'true' then now() end
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Mantém o e-mail do perfil sincronizado quando o usuário troca de e-mail.
create or replace function public.handle_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.email is distinct from old.email then
    update public.users_profiles set email = new.email where id = new.id;
  end if;
  return new;
end;
$$;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row execute function public.handle_user_email_change();

-- Verifica se o usuário atual é administrador (security definer evita recursão de RLS).
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.users_profiles
    where id = auth.uid() and role = 'admin' and is_blocked = false
  );
$$;

-- ---------------------------------------------------------------------
-- SUBSCRIPTIONS — escrita exclusiva do backend (webhook do Stripe)
-- ---------------------------------------------------------------------
create table public.subscriptions (
  id                      uuid primary key default gen_random_uuid(),
  user_id                 uuid not null references auth.users (id) on delete cascade,
  plan_id                 text not null references public.plans (id),
  status                  text not null default 'incomplete'
                          check (status in ('trialing', 'active', 'past_due', 'canceled', 'incomplete', 'unpaid')),
  provider                text not null default 'stripe',
  provider_customer_id    text,
  provider_subscription_id text unique,
  current_period_start    timestamptz,
  current_period_end      timestamptz,
  cancel_at_period_end    boolean not null default false,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create index subscriptions_user_idx on public.subscriptions (user_id);
create trigger subscriptions_updated_at before update on public.subscriptions
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- SEARCHES — cada pesquisa feita na Places API
-- Criadas pelo backend (que verifica o limite do plano antes de consultar o Google).
-- ---------------------------------------------------------------------
create table public.searches (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id) on delete cascade,
  segment         text not null,
  query_text      text not null,                  -- texto efetivamente enviado à API
  country         text not null default 'BR',
  state           text,
  city            text,
  neighborhood    text,
  radius_km       numeric(6, 2),
  center_lat      double precision,
  center_lng      double precision,
  filters         jsonb not null default '{}'::jsonb,
  status          text not null default 'running' check (status in ('running', 'completed', 'failed')),
  results_count   integer not null default 0,
  saved_count     integer not null default 0,
  error_message   text,
  created_at      timestamptz not null default now(),
  completed_at    timestamptz
);

create index searches_user_created_idx on public.searches (user_id, created_at desc);

-- ---------------------------------------------------------------------
-- LEADS
-- Deduplicação: um mesmo Place ID só existe uma vez por conta (unique user_id + place_id).
-- ATENÇÃO (termos do Google Maps Platform): o Place ID pode ser guardado indefinidamente;
-- os demais campos vindos do Google têm restrições de cache. Ver README, seção "Google Places".
-- ---------------------------------------------------------------------
create table public.leads (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade,
  search_id         uuid references public.searches (id) on delete set null,
  source            text not null default 'google_places' check (source in ('google_places', 'manual')),
  place_id          text,
  name              text not null,
  category          text,
  phone             text,
  phone_e164        text,
  address           text,
  neighborhood      text,
  city              text,
  state             text,
  country           text,
  postal_code       text,
  website           text,
  google_maps_url   text,
  rating            numeric(2, 1),
  reviews_count     integer,
  latitude          double precision,
  longitude         double precision,
  status            text not null default 'novo'
                    check (status in ('novo', 'pendente', 'contatado', 'respondeu', 'interessado', 'nao_interessado', 'convertido')),
  -- LGPD / WhatsApp
  whatsapp_opt_out  boolean not null default false,
  opted_out_at      timestamptz,
  data_refreshed_at timestamptz not null default now(),
  found_at          timestamptz not null default now(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint leads_user_place_unique unique (user_id, place_id)
);

create index leads_user_status_idx on public.leads (user_id, status);
create index leads_user_city_idx on public.leads (user_id, city);
create index leads_user_category_idx on public.leads (user_id, category);
create index leads_user_found_idx on public.leads (user_id, found_at desc);
create index leads_search_idx on public.leads (search_id);

create trigger leads_updated_at before update on public.leads
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- LEAD_NOTES — observações e histórico manual
-- ---------------------------------------------------------------------
create table public.lead_notes (
  id          uuid primary key default gen_random_uuid(),
  lead_id     uuid not null references public.leads (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  content     text not null check (char_length(content) between 1 and 5000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index lead_notes_lead_idx on public.lead_notes (lead_id, created_at desc);
create trigger lead_notes_updated_at before update on public.lead_notes
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- LEAD_STATUS_HISTORY — preenchida automaticamente por trigger
-- ---------------------------------------------------------------------
create table public.lead_status_history (
  id           uuid primary key default gen_random_uuid(),
  lead_id      uuid not null references public.leads (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  from_status  text,
  to_status    text not null,
  changed_at   timestamptz not null default now()
);

create index lead_status_history_lead_idx on public.lead_status_history (lead_id, changed_at desc);
create index lead_status_history_user_idx on public.lead_status_history (user_id, changed_at desc);

create or replace function public.log_lead_status_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.lead_status_history (lead_id, user_id, from_status, to_status)
    values (new.id, new.user_id, null, new.status);
  elsif new.status is distinct from old.status then
    insert into public.lead_status_history (lead_id, user_id, from_status, to_status)
    values (new.id, new.user_id, old.status, new.status);
  end if;
  return new;
end;
$$;

create trigger leads_status_history
  after insert or update of status on public.leads
  for each row execute function public.log_lead_status_change();

-- ---------------------------------------------------------------------
-- MESSAGE_TEMPLATES
-- ---------------------------------------------------------------------
create table public.message_templates (
  id                      uuid primary key default gen_random_uuid(),
  user_id                 uuid not null references auth.users (id) on delete cascade,
  name                    text not null check (char_length(name) between 1 and 120),
  body                    text not null check (char_length(body) between 1 and 4096),
  category                text not null default 'prospeccao',
  -- Vínculo com um modelo aprovado na WhatsApp Business Platform (quando houver)
  whatsapp_template_name  text,
  whatsapp_language       text default 'pt_BR',
  whatsapp_status         text check (whatsapp_status in ('pending', 'approved', 'rejected', 'paused', 'disabled')),
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create index message_templates_user_idx on public.message_templates (user_id, updated_at desc);
create trigger message_templates_updated_at before update on public.message_templates
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- WHATSAPP_CONNECTIONS — o token NUNCA é legível pelo cliente (ver grants abaixo)
-- ---------------------------------------------------------------------
create table public.whatsapp_connections (
  id                      uuid primary key default gen_random_uuid(),
  user_id                 uuid not null unique references auth.users (id) on delete cascade,
  waba_id                 text not null,
  phone_number_id         text not null unique,
  display_phone_number    text,
  verified_name           text,
  quality_rating          text,
  status                  text not null default 'connected' check (status in ('connected', 'disconnected', 'error')),
  access_token_encrypted  text,          -- AES-256-GCM, chave em TOKEN_ENCRYPTION_KEY (servidor)
  token_expires_at        timestamptz,
  connected_at            timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create trigger whatsapp_connections_updated_at before update on public.whatsapp_connections
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- MESSAGE_HISTORY
-- ---------------------------------------------------------------------
create table public.message_history (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade,
  lead_id           uuid references public.leads (id) on delete set null,
  template_id       uuid references public.message_templates (id) on delete set null,
  direction         text not null check (direction in ('outbound', 'inbound')),
  channel           text not null check (channel in ('cloud_api', 'manual')),
  to_phone          text,
  from_phone        text,
  body              text,
  wa_message_id     text unique,
  status            text not null default 'queued'
                    check (status in ('queued', 'opened_manual', 'sent', 'delivered', 'read', 'failed', 'received')),
  error_message     text,
  created_at        timestamptz not null default now(),
  status_updated_at timestamptz
);

create index message_history_user_idx on public.message_history (user_id, created_at desc);
create index message_history_lead_idx on public.message_history (lead_id, created_at desc);

-- ---------------------------------------------------------------------
-- USAGE_LOGS — consumo do plano e chamadas a APIs externas (escrita só do backend)
-- ---------------------------------------------------------------------
create table public.usage_logs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references auth.users (id) on delete set null,
  action      text not null,     -- 'search', 'places_text_search', 'places_details', 'whatsapp_send', 'export', 'auth_*' ...
  quantity    integer not null default 1,
  metadata    jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

create index usage_logs_user_action_idx on public.usage_logs (user_id, action, created_at desc);
create index usage_logs_created_idx on public.usage_logs (created_at desc);

-- ---------------------------------------------------------------------
-- CONSENT_RECORDS — base legal, origem do contato, opt-in e opt-out (LGPD)
-- ---------------------------------------------------------------------
create table public.consent_records (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  lead_id       uuid references public.leads (id) on delete cascade,
  phone         text,
  channel       text not null default 'whatsapp' check (channel in ('whatsapp', 'email', 'phone')),
  legal_basis   text not null check (legal_basis in ('consentimento', 'legitimo_interesse', 'execucao_contrato')),
  status        text not null check (status in ('granted', 'revoked', 'opted_out')),
  source        text not null,          -- ex.: 'google_places_public_business_data', 'formulario_site', 'resposta_whatsapp'
  evidence      text,                   -- ex.: id da mensagem em que o lead pediu descadastro
  recorded_at   timestamptz not null default now(),
  revoked_at    timestamptz
);

create index consent_records_user_lead_idx on public.consent_records (user_id, lead_id, recorded_at desc);
create index consent_records_phone_idx on public.consent_records (user_id, phone);

-- =====================================================================
-- RLS
-- =====================================================================
alter table public.plans               enable row level security;
alter table public.users_profiles      enable row level security;
alter table public.subscriptions       enable row level security;
alter table public.searches            enable row level security;
alter table public.leads               enable row level security;
alter table public.lead_notes          enable row level security;
alter table public.lead_status_history enable row level security;
alter table public.message_templates   enable row level security;
alter table public.whatsapp_connections enable row level security;
alter table public.message_history     enable row level security;
alter table public.usage_logs          enable row level security;
alter table public.consent_records     enable row level security;

-- PLANS: qualquer pessoa pode ver os planos ativos (página de preços).
create policy "plans_select_active" on public.plans
  for select using (active = true or public.is_admin());

-- USERS_PROFILES
create policy "profiles_select_own" on public.users_profiles
  for select using (id = auth.uid() or public.is_admin());
create policy "profiles_update_own" on public.users_profiles
  for update using (id = auth.uid()) with check (id = auth.uid());
-- O usuário só pode alterar estes campos — role e is_blocked ficam fora do alcance dele.
revoke update on public.users_profiles from authenticated, anon;
grant update (full_name, company_name, phone, avatar_url) on public.users_profiles to authenticated;

-- SUBSCRIPTIONS: leitura própria; escrita só via service role.
create policy "subscriptions_select_own" on public.subscriptions
  for select using (user_id = auth.uid() or public.is_admin());

-- SEARCHES: leitura e exclusão próprias; criação/atualização só pelo backend (controle de limite).
create policy "searches_select_own" on public.searches
  for select using (user_id = auth.uid() or public.is_admin());
create policy "searches_delete_own" on public.searches
  for delete using (user_id = auth.uid());

-- LEADS: CRUD completo do dono.
create policy "leads_select_own" on public.leads
  for select using (user_id = auth.uid());
create policy "leads_insert_own" on public.leads
  for insert with check (user_id = auth.uid());
create policy "leads_update_own" on public.leads
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "leads_delete_own" on public.leads
  for delete using (user_id = auth.uid());

-- LEAD_NOTES: só em leads do próprio usuário.
create policy "lead_notes_select_own" on public.lead_notes
  for select using (user_id = auth.uid());
create policy "lead_notes_insert_own" on public.lead_notes
  for insert with check (
    user_id = auth.uid()
    and exists (select 1 from public.leads l where l.id = lead_id and l.user_id = auth.uid())
  );
create policy "lead_notes_update_own" on public.lead_notes
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "lead_notes_delete_own" on public.lead_notes
  for delete using (user_id = auth.uid());

-- LEAD_STATUS_HISTORY: somente leitura (gravada pelo trigger).
create policy "lead_status_history_select_own" on public.lead_status_history
  for select using (user_id = auth.uid());

-- MESSAGE_TEMPLATES: CRUD do dono. Campos de aprovação do WhatsApp são atualizados pelo backend.
create policy "message_templates_select_own" on public.message_templates
  for select using (user_id = auth.uid());
create policy "message_templates_insert_own" on public.message_templates
  for insert with check (user_id = auth.uid());
create policy "message_templates_update_own" on public.message_templates
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "message_templates_delete_own" on public.message_templates
  for delete using (user_id = auth.uid());

-- WHATSAPP_CONNECTIONS: o usuário vê a própria conexão, mas NÃO a coluna do token.
create policy "whatsapp_connections_select_own" on public.whatsapp_connections
  for select using (user_id = auth.uid());
create policy "whatsapp_connections_delete_own" on public.whatsapp_connections
  for delete using (user_id = auth.uid());
revoke select on public.whatsapp_connections from authenticated, anon;
grant select (id, user_id, waba_id, phone_number_id, display_phone_number, verified_name,
              quality_rating, status, token_expires_at, connected_at, updated_at)
  on public.whatsapp_connections to authenticated;

-- MESSAGE_HISTORY: leitura própria; o usuário só registra envios MANUAIS.
-- Envios pela Cloud API e mensagens recebidas (webhook) são gravados pelo backend.
create policy "message_history_select_own" on public.message_history
  for select using (user_id = auth.uid());
create policy "message_history_insert_manual" on public.message_history
  for insert with check (
    user_id = auth.uid() and channel = 'manual' and direction = 'outbound'
    and (lead_id is null or exists (select 1 from public.leads l where l.id = lead_id and l.user_id = auth.uid()))
  );

-- USAGE_LOGS: leitura própria (e admin). Escrita só pelo backend.
create policy "usage_logs_select_own" on public.usage_logs
  for select using (user_id = auth.uid() or public.is_admin());

-- CONSENT_RECORDS: o dono registra e consulta. Não há update/delete: o histórico é imutável;
-- uma revogação é um novo registro com status 'revoked' ou 'opted_out'.
create policy "consent_records_select_own" on public.consent_records
  for select using (user_id = auth.uid());
create policy "consent_records_insert_own" on public.consent_records
  for insert with check (
    user_id = auth.uid()
    and (lead_id is null or exists (select 1 from public.leads l where l.id = lead_id and l.user_id = auth.uid()))
  );

-- =====================================================================
-- Funções de leitura para o dashboard (security invoker = respeitam o RLS)
-- =====================================================================
create or replace function public.dashboard_stats()
returns json
language sql
stable
security invoker
set search_path = public
as $$
  select json_build_object(
    'leads_found',     coalesce((select sum(results_count) from public.searches where user_id = auth.uid()), 0),
    'leads_saved',     (select count(*) from public.leads where user_id = auth.uid()),
    'leads_contacted', (select count(*) from public.leads where user_id = auth.uid()
                          and status in ('contatado', 'respondeu', 'interessado', 'nao_interessado', 'convertido')),
    'leads_replied',   (select count(*) from public.leads where user_id = auth.uid()
                          and status in ('respondeu', 'interessado', 'nao_interessado', 'convertido')),
    'leads_converted', (select count(*) from public.leads where user_id = auth.uid() and status = 'convertido'),
    'searches_total',  (select count(*) from public.searches where user_id = auth.uid())
  );
$$;

grant execute on function public.dashboard_stats() to authenticated;

-- >>>>>>>>>> 20261203000002_contacts_and_charts.sql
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

-- >>>>>>>>>> 20261203000003_my_leads.sql
-- =====================================================================
-- LeadFinder — migration 3: Meus Leads (CRM) compatível com os termos do Google
--
-- Um lead salvo guarda o Place ID (permitido pelos termos) + o que o PRÓPRIO
-- usuário produz: status, observações, histórico e dados de contato que ele
-- digitar. Nome, endereço, telefone, site e avaliações NÃO são gravados:
-- são consultados na Place Details API na hora de exibir.
-- As colunas antigas de dados do Google (phone, address, website, rating...)
-- permanecem na tabela por compatibilidade, mas o app não as preenche.
-- =====================================================================

alter table public.leads alter column name drop not null;

alter table public.leads
  add column if not exists segment       text,   -- segmento da pesquisa que originou o lead (digitado pelo usuário)
  add column if not exists label         text,   -- apelido/identificação dada pelo usuário
  add column if not exists contact_name  text,   -- pessoa de contato informada pelo usuário
  add column if not exists contact_phone text,   -- telefone informado pelo usuário (ex.: WhatsApp do responsável)
  add column if not exists contact_email text,
  add column if not exists last_contact_at timestamptz;

alter table public.leads
  add constraint leads_label_len check (label is null or char_length(label) <= 120),
  add constraint leads_contact_name_len check (contact_name is null or char_length(contact_name) <= 120),
  add constraint leads_contact_phone_len check (contact_phone is null or char_length(contact_phone) <= 30),
  add constraint leads_contact_email_len check (contact_email is null or char_length(contact_email) <= 160),
  add constraint leads_google_needs_place check (source <> 'google_places' or place_id is not null);

create index if not exists leads_user_segment_idx on public.leads (user_id, segment);

comment on column public.leads.name is 'Não preencher com dados do Google (termos do Maps Platform). Use label.';
comment on column public.leads.phone is 'Obsoleto: não gravar dados do Google. Use contact_phone (digitado pelo usuário).';

-- Ao registrar um contato ligado a um lead, atualiza a data do último contato.
create or replace function public.touch_lead_last_contact()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.lead_id is not null and new.direction = 'outbound' then
    update public.leads set last_contact_at = new.created_at
    where id = new.lead_id and user_id = new.user_id;
  end if;
  return new;
end;
$$;

drop trigger if exists message_history_touch_lead on public.message_history;
create trigger message_history_touch_lead
  after insert on public.message_history
  for each row execute function public.touch_lead_last_contact();

-- Contadores por status para os filtros da página.
create or replace function public.lead_status_counts()
returns json
language sql
stable
security invoker
set search_path = public
as $$
  select coalesce(json_object_agg(status, n), '{}'::json)
  from (select status, count(*) as n from public.leads where user_id = auth.uid() group by status) t;
$$;

grant execute on function public.lead_status_counts() to authenticated;

-- Soma de consumo (quantity) por ação desde uma data — usada pela trava da cota gratuita do Google.
-- Só o backend (service role) chama esta função.
create or replace function public.usage_sum(p_action text, p_since timestamptz)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(quantity), 0)::bigint from public.usage_logs where action = p_action and created_at >= p_since;
$$;

revoke execute on function public.usage_sum(text, timestamptz) from public, anon, authenticated;

-- >>>>>>>>>> 20261211000004_admin.sql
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

-- >>>>>>>>>> 20261211000005_whatsapp_free_lgpd.sql
-- =====================================================================
-- LeadFinder — migration 5: WhatsApp normal, respostas manuais, plataforma grátis
-- =====================================================================

-- ---------------------------------------------------------------------
-- WhatsApp normal: número do próprio usuário e como abrir as conversas
-- ---------------------------------------------------------------------
alter table public.users_profiles
  add column if not exists whatsapp_number text,
  add column if not exists whatsapp_open_mode text not null default 'app';

do $$ begin
  alter table public.users_profiles add constraint users_profiles_wa_mode check (whatsapp_open_mode in ('app', 'web'));
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.users_profiles add constraint users_profiles_wa_number check (whatsapp_number is null or whatsapp_number ~ '^[0-9]{10,15}$');
exception when duplicate_object then null; end $$;

-- O usuário pode editar esses dois campos do próprio perfil (além dos que já podia).
grant update (whatsapp_number, whatsapp_open_mode) on public.users_profiles to authenticated;

-- ---------------------------------------------------------------------
-- Respostas registradas manualmente
-- Com o WhatsApp normal, a plataforma não recebe as mensagens: o usuário
-- marca "o cliente respondeu" e isso vira um registro 'inbound' + status.
-- ---------------------------------------------------------------------
drop policy if exists "message_history_insert_manual" on public.message_history;
create policy "message_history_insert_manual" on public.message_history
  for insert with check (
    user_id = auth.uid() and channel = 'manual'
    and (
      (direction = 'outbound' and status = 'opened_manual')
      or (direction = 'inbound' and status = 'received' and lead_id is not null)
    )
    and (lead_id is null or exists (select 1 from public.leads l where l.id = lead_id and l.user_id = auth.uid()))
    and (search_id is null or exists (select 1 from public.searches s where s.id = search_id and s.user_id = auth.uid()))
    and (template_id is null or exists (select 1 from public.message_templates t where t.id = template_id and t.user_id = auth.uid()))
  );

-- Permite desfazer um registro manual (ex.: marcou resposta por engano).
drop policy if exists "message_history_delete_manual" on public.message_history;
create policy "message_history_delete_manual" on public.message_history
  for delete using (user_id = auth.uid() and channel = 'manual');

-- ---------------------------------------------------------------------
-- Plataforma gratuita por enquanto: todos usam o Premium.
-- Para voltar a cobrar, mude em Administração › Configurações.
-- ---------------------------------------------------------------------
insert into public.app_settings (key, value) values ('default_plan_id', '"premium"'::jsonb)
on conflict (key) do update set value = excluded.value, updated_at = now();

-- >>>>>>>>>> 20261211000006_backfill_profiles.sql
-- =====================================================================
-- LeadFinder — migration 6: cria o perfil de contas que já existiam
-- Quem se cadastrou ANTES das migrations rodarem não ganhou linha em
-- users_profiles (o gatilho ainda não existia). Seguro rodar mais de uma vez.
-- =====================================================================
insert into public.users_profiles (id, email, full_name)
select u.id, u.email, nullif(trim(u.raw_user_meta_data ->> 'full_name'), '')
from auth.users u
where not exists (select 1 from public.users_profiles p where p.id = u.id);

-- >>>>>>>>>> 20261211000007_openstreetmap.sql
-- =====================================================================
-- LeadFinder — migration 7: OpenStreetMap como fonte de dados da busca
--
-- Dados do OpenStreetMap (licença ODbL) PODEM ser guardados e exportados,
-- desde que a fonte seja citada. Por isso, leads vindos do OSM guardam
-- nome, telefone, endereço e site. Leads do Google continuam guardando só o Place ID.
-- =====================================================================

alter table public.leads drop constraint if exists leads_source_check;
alter table public.leads
  add constraint leads_source_check check (source in ('google_places', 'openstreetmap', 'manual'));

comment on column public.leads.name is 'Preenchido para leads do OpenStreetMap (ODbL). Nunca preencher com dados do Google.';
comment on column public.leads.phone is 'Preenchido para leads do OpenStreetMap. Nunca preencher com dados do Google.';

-- Fonte de dados da busca: 'osm' (gratuito, sem cartão) ou 'google'. Editável em Administração › Configurações.
insert into public.app_settings (key, value) values ('search_provider', '"osm"'::jsonb)
on conflict (key) do update set value = excluded.value, updated_at = now();
