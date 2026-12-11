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
