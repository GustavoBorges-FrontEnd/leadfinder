-- =====================================================================
-- LeadFinder — migration 6: cria o perfil de contas que já existiam
-- Quem se cadastrou ANTES das migrations rodarem não ganhou linha em
-- users_profiles (o gatilho ainda não existia). Seguro rodar mais de uma vez.
-- =====================================================================
insert into public.users_profiles (id, email, full_name)
select u.id, u.email, nullif(trim(u.raw_user_meta_data ->> 'full_name'), '')
from auth.users u
where not exists (select 1 from public.users_profiles p where p.id = u.id);
