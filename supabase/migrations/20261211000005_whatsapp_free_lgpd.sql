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
