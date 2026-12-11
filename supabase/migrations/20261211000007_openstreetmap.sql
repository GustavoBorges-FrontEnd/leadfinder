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
