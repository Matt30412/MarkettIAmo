-- Solo per i test locali su Postgres "nudo": simula ruoli e schema auth di Supabase.
-- Su Supabase NON va eseguito (esiste già tutto).
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema if not exists auth;
create or replace function auth.jwt() returns jsonb language sql stable
  return coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb;
create or replace function auth.uid() returns uuid language sql stable
  return nullif(auth.jwt() ->> 'sub', '')::uuid;
grant usage on schema auth, public to anon, authenticated, service_role;
-- Il caso peggiore dei due mondi: le funzioni nuove sono eseguibili da tutti (default di Supabase),
-- le tabelle nuove da nessuno (progetti Supabase recenti). Le migrazioni devono reggere comunque.
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
-- Come su Supabase: le estensioni stanno nello schema "extensions", che è nel search_path.
create schema if not exists extensions;
grant usage on schema extensions to anon, authenticated, service_role;
do $$ begin
  execute format('alter database %I set search_path = "$user", public, extensions', current_database());
end $$;
-- L'immagine docker postgis/postgis installa già PostGIS in "public": si toglie, così la
-- migrazione la crea in "extensions" come su Supabase (il database di test è vuoto).
drop extension if exists postgis_tiger_geocoder cascade;
drop extension if exists postgis_topology cascade;
drop extension if exists postgis cascade;
drop extension if exists fuzzystrmatch cascade;
