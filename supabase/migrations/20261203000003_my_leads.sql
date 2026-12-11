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
