-- Elenco completo di chi può eseguire cosa: una funzione nuova senza permessi pensati fa fallire il test.
\set ON_ERROR_STOP on
do $$
declare
  v_attesi text[] := array[
    'anon:componi_pacchetto', 'anon:disclaimer_corrente', 'anon:e_admin', 'anon:f_unaccent',
    'anon:fattore_strada', 'anon:offerta_valida_in_negozio', 'anon:oggi', 'anon:pacchetto_tragitto',
    'anon:pacchetto_zona', 'anon:prezzo_riferimento', 'anon:punto_valido', 'anon:richiedi_accesso_partner',
    'anon:versione_dati'];
  v_autenticati text[] := array[
    'approva_invio_partner', 'approva_riga_estratta', 'registra_chiave_api_partner', 'registra_spesa',
    'revoca_chiave_api_partner', 'riepilogo_risparmio', 'rifiuta_invio_partner', 'risolvi_segnalazione',
    'scarta_riga_estratta', 'segnala_errore', 'verifica_partner'];
  v_trovati text[];
  v_differenze text;
begin
  -- authenticated può fare tutto quello che può anon, più le funzioni qui sopra
  v_attesi := v_attesi
    || array(select replace(x, 'anon:', 'authenticated:') from unnest(v_attesi) x)
    || array(select 'authenticated:' || x from unnest(v_autenticati) x);
  select array_agg(distinct r.rolname || ':' || p.proname) into v_trovati
    from pg_proc p, pg_roles r
   where p.pronamespace = 'public'::regnamespace and r.rolname in ('anon', 'authenticated')
     and has_function_privilege(r.oid, p.oid, 'execute');
  select string_agg(x, ', ') into v_differenze from (
    (select '+' || x as x from unnest(v_trovati) x except select '+' || x from unnest(v_attesi) x)
    union all
    (select '-' || x from unnest(v_attesi) x except select '-' || x from unnest(v_trovati) x)) d;
  if v_differenze is not null then
    raise exception 'FALLITO: permessi delle funzioni diversi dal previsto: %', v_differenze;
  end if;

  select string_agg(p.proname, ', ') into v_differenze from pg_proc p
   where p.pronamespace = 'public'::regnamespace and not has_function_privilege('service_role', p.oid, 'execute');
  if v_differenze is not null then raise exception 'FALLITO: service_role non esegue %', v_differenze; end if;

  -- security definer senza search_path fisso = funzione dirottabile
  select string_agg(p.proname, ', ') into v_differenze from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.prosecdef
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%');
  if v_differenze is not null then raise exception 'FALLITO: security definer senza search_path: %', v_differenze; end if;

  select string_agg(c.relname, ', ') into v_differenze from pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v')
     and not has_table_privilege('service_role', c.oid, 'select');
  if v_differenze is not null then raise exception 'FALLITO: service_role non legge %', v_differenze; end if;
  if has_table_privilege('anon', 'public.offerte', 'insert, update, delete, truncate')
     or has_table_privilege('authenticated', 'public.spese', 'insert, update') then
    raise exception 'FALLITO: scritture dirette concesse'; end if;
  raise notice 'OK E1: ogni funzione e tabella ha solo i permessi previsti';
end $$;
\echo TEST PERMESSI PASSATI
