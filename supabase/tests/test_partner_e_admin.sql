-- Test del flusso Partner API, verifica identità supermercati e revisione admin.
-- Eseguito dopo test_schema.sql da supabase/tests/esegui_test.sh.
\set ON_ERROR_STOP on

-- 1. Un anonimo può richiedere accesso partner ma NON può leggere le tabelle partner né approvarsi.
set role anon;
select set_config('request.jwt.claims', '{}', false);
do $$
declare
  v_res jsonb;
  v_neg bigint;
begin
  select (public.pacchetto_zona(40.7975, 14.0495, 10) -> 'negozi' -> 0 ->> 'id')::bigint into v_neg;
  v_res := public.richiedi_accesso_partner(
    'Supermercato Flegreo Srl',
    '12345678901',
    'direzione@flegreosrl.it',
    array[v_neg],
    'flegreosrl@pec.it',
    'https://flegreosrl.it',
    '+39 081 5550101',
    'crai'
  );
  if v_res ->> 'stato' <> 'in_attesa' then
    raise exception 'FALLITO: stato iniziale atteso in_attesa, avuto %', v_res;
  end if;
  if coalesce(v_res ->> 'codice_verifica', '') not like 'SMK-VERIFY-%' then
    raise exception 'FALLITO: codice verifica mancante %', v_res;
  end if;
  if (select count(*) from public.partner_supermercati) <> 0 then
    raise exception 'FALLITO: anon legge partner_supermercati';
  end if;
  if (select count(*) from public.chiavi_api_partner) <> 0 then
    raise exception 'FALLITO: anon legge chiavi_api_partner';
  end if;
  if (select count(*) from public.invii_partner) <> 0 then
    raise exception 'FALLITO: anon legge invii_partner';
  end if;
  raise notice 'OK P1: richiesta partner creata in stato in_attesa e tabelle isolate da anon';
end $$;
reset role;

-- 2. Utente normale NON può verificare partner o registrare chiavi API.
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', false);
do $$
declare v_pid bigint;
begin
  -- Con authenticated non può nemmeno chiamare verifica_partner o registra_chiave_api_partner.
  begin
    perform public.verifica_partner(1, 'verificato', 'revisione_obbligatoria', 'pec');
    raise exception 'FALLITO: non-admin ha verificato partner';
  exception when insufficient_privilege then
    raise notice 'OK P2: solo admin verifica i partner';
  end;
  begin
    perform public.registra_chiave_api_partner(1, 'chiave', 'smk_live_abc', repeat('a', 64));
    raise exception 'FALLITO: non-admin ha creato chiave API';
  exception when insufficient_privilege then
    raise notice 'OK P2b: solo admin crea chiavi API';
  end;
  -- Non può chiamare autentica_chiave_partner (riservata al service_role / Edge Function).
  begin
    perform public.autentica_chiave_partner(repeat('a', 64));
    raise exception 'FALLITO: authenticated ha chiamato autentica_chiave_partner';
  exception when insufficient_privilege then
    raise notice 'OK P2c: autentica_chiave_partner riservata a service_role';
  end;
end $$;
reset role;

-- 3. Admin verifica il partner, emette chiave API e controlla autenticazione + scoping negozi.
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333","app_metadata":{"role":"admin"}}', false);
do $$
declare
  v_pid bigint;
  v_kid bigint;
  v_nid bigint;
  v_iid bigint;
  v_oid bigint;
  v_prod bigint;
  v_hash text := repeat('b', 64);
begin
  select id into v_pid from public.partner_supermercati where partita_iva = '12345678901';
  perform public.verifica_partner(v_pid, 'verificato', 'revisione_obbligatoria', 'pec', 'PEC verificata', true);
  v_kid := public.registra_chiave_api_partner(v_pid, 'Gestionale Cassa', 'smk_live_bbbb', v_hash);
  if v_kid is null then
    raise exception 'FALLITO: chiave API non registrata';
  end if;

  select negozio_id into v_nid from public.partner_negozi where partner_id = v_pid and approvato limit 1;
  select id into v_prod from public.prodotti limit 1;

  insert into public.invii_partner (
    partner_id, chiave_api_id, negozio_id, prodotto_id, descrizione, marca, formato,
    prezzo, prezzo_prima, solo_con_carta, valida_dal, valida_al, url_fonte
  ) values (
    v_pid, v_kid, v_nid, v_prod, 'Barilla Spaghetti n.5 500 g', 'Barilla', '500 g',
    0.79, 1.29, false, current_date - 1, current_date + 6, 'https://flegreosrl.it/offerte'
  ) returning id into v_iid;

  if (select count(*) from public.coda_invii_partner where id = v_iid) <> 1 then
    raise exception 'FALLITO: invio partner assente da coda_invii_partner';
  end if;

  v_oid := public.approva_invio_partner(v_iid, v_prod);
  if v_oid is null then
    raise exception 'FALLITO: offerta partner non pubblicata';
  end if;
  raise notice 'OK P3: verifica partner, chiave API, coda invii e pubblicazione ok (offerta %)', v_oid;
end $$;
reset role;

-- 4. Service role può autenticare la chiave e verificare i negozi autorizzati.
do $$
declare v_auth jsonb;
begin
  v_auth := public.autentica_chiave_partner(repeat('b', 64));
  if v_auth is null or jsonb_array_length(v_auth -> 'negozi_autorizzati') <> 1 then
    raise exception 'FALLITO: autentica_chiave_partner fallita %', v_auth;
  end if;
  raise notice 'OK P4: autentica_chiave_partner restituisce negozi autorizzati %', v_auth -> 'negozi_autorizzati';
end $$;

-- 5. Anonimo vede l'offerta pubblicata dal partner in pacchetto_zona con origine='partner_api'.
set role anon;
select set_config('request.jwt.claims', '{}', false);
do $$
declare p jsonb;
begin
  p := public.pacchetto_zona(40.7975, 14.0495, 10);
  if not exists (
    select 1 from jsonb_array_elements(p -> 'offerte') x
    where x ->> 'origine' = 'partner_api' and (x ->> 'negozio_id') is not null
  ) then
    raise exception 'FALLITO: offerta partner_api mancante in pacchetto_zona';
  end if;
  if p::text ~* '(immagin|image|foto|logo)' then
    raise exception 'FALLITO: campi immagine presenti nel pacchetto dopo estensione partner';
  end if;
  raise notice 'OK P5: offerta partner_api visibile in pacchetto_zona senza campi immagine';
end $$;
reset role;

\echo TEST PARTNER E ADMIN PASSATI
