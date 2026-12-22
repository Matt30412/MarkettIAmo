-- Doppi clic, ritentativi, dati mancanti: niente doppioni e niente stati incoerenti.
\set ON_ERROR_STOP on

-- 1. Volantini: stesso PDF ammesso per zone diverse, rifiutato nella stessa zona
insert into public.zone_volantino (catena_id, nome) values ('crai', 'negozio-a'), ('crai', 'negozio-b');
do $$
declare
  a bigint := (select id from public.zone_volantino where nome = 'negozio-a');
  b bigint := (select id from public.zone_volantino where nome = 'negozio-b');
  v_id bigint;
begin
  insert into public.volantini (catena_id, zona_volantino_id, url_fonte, hash_pdf)
  values ('crai', a, 'https://crai.it/a', 'h1'), ('crai', b, 'https://crai.it/b', 'h1'),
         ('crai', null, 'https://crai.it/c', 'h1'), ('crai', a, 'https://crai.it/d', null),
         ('crai', a, 'https://crai.it/e', null);
  begin
    insert into public.volantini (catena_id, zona_volantino_id, url_fonte, hash_pdf) values ('crai', a, 'https://crai.it/f', 'h1');
    raise exception 'FALLITO B1: PDF doppio nella stessa zona';
  exception when unique_violation then null; end;
  begin
    insert into public.volantini (catena_id, zona_volantino_id, url_fonte, hash_pdf) values ('crai', null, 'https://crai.it/f', 'h1');
    raise exception 'FALLITO B1: PDF doppio senza zona';
  exception when unique_violation then null; end;
  raise notice 'OK B1: stesso PDF una volta sola per zona';

  update public.volantini set aggiornato_il = '2000-01-01' where url_fonte = 'https://crai.it/a' returning id into v_id;
  if (select aggiornato_il from public.volantini where id = v_id) < now() then
    raise exception 'FALLITO B2: aggiornato_il non è deciso dal server'; end if;
  raise notice 'OK B2: aggiornato_il segue ogni modifica';
end $$;

-- 2. Revisione: una riga si approva o si scarta una volta sola
insert into public.volantini (catena_id, zona_volantino_id, titolo, url_fonte, url_pdf, valido_dal, valido_al)
select 'crai', id, 'Test revisione', 'https://crai.it/a', 'https://strapi.crai.it/a.pdf#x', public.oggi(), public.oggi() + 5
from public.zone_volantino where nome = 'negozio-a';
insert into public.pagine (volantino_id, numero, percorso_immagine, hash_immagine)
select id, 7, 'x.png', 'x' from public.volantini where titolo = 'Test revisione';
insert into public.righe_estratte (pagina_id, dati, nome_letto, prezzo, modello)
select p.id, '{}', n, 1, 'test' from public.pagine p, unnest(array['Riga uno', 'Riga due']) n where p.hash_immagine = 'x';

set role authenticated;
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333","app_metadata":{"role":"admin"}}', false);
do $$
declare
  v_uno bigint := (select id from public.righe_estratte where nome_letto = 'Riga uno');
  v_due bigint := (select id from public.righe_estratte where nome_letto = 'Riga due');
  v_prod bigint := (select min(id) from public.prodotti);
  v_off bigint;
begin
  v_off := public.approva_riga_estratta(v_uno, v_prod, 'Riga uno', 1);
  if (select url_fonte from public.offerte where id = v_off) <> 'https://strapi.crai.it/a.pdf#page=7' then
    raise exception 'FALLITO B3: link alla fonte sbagliato'; end if;
  begin
    perform public.approva_riga_estratta(v_uno, v_prod, 'Riga uno', 1);
    raise exception 'FALLITO B3: riga approvata due volte';
  exception when object_not_in_prerequisite_state then null; end;
  begin
    perform public.scarta_riga_estratta(v_uno);
    raise exception 'FALLITO B3: riga scartata dopo la pubblicazione';
  exception when no_data_found then null; end;
  if (select count(*) from public.offerte where riga_id = v_uno) <> 1 then raise exception 'FALLITO B3: doppione'; end if;
  perform public.scarta_riga_estratta(v_due, 'illeggibile');
  begin
    perform public.approva_riga_estratta(v_due, v_prod, 'Riga due', 1);
    raise exception 'FALLITO B3: riga scartata poi approvata';
  exception when object_not_in_prerequisite_state then null; end;
  raise notice 'OK B3: ogni riga si revisiona una volta sola';
end $$;

-- 3. Invii partner: doppia approvazione e rifiuto dopo la pubblicazione
do $$
declare v_id bigint := (select max(id) from public.invii_partner where stato = 'pubblicata');
begin
  begin
    perform public.approva_invio_partner(v_id);
    raise exception 'FALLITO B4: invio approvato due volte';
  exception when object_not_in_prerequisite_state then null; end;
  begin
    perform public.rifiuta_invio_partner(v_id, 'x');
    raise exception 'FALLITO B4: invio pubblicato poi rifiutato';
  exception when no_data_found then null; end;
  raise notice 'OK B4: ogni invio si revisiona una volta sola';
end $$;
reset role;

-- 4. registra_invii_partner: pubblicazione diretta, ritentativi, negozio non autorizzato, tutto o niente
create temp table t_partner as
select c.id as chiave, c.partner_id as partner,
       (select negozio_id from public.partner_negozi n where n.partner_id = c.partner_id and approvato limit 1) as negozio,
       (select min(id) from public.prodotti) as prodotto
from public.chiavi_api_partner c where hash_chiave = repeat('b', 64);
grant select on t_partner to service_role;
update public.partner_supermercati set livello_fiducia = 'pubblicazione_diretta' where id = (select partner from t_partner);
set role service_role;
select set_config('request.jwt.claims', '{}', false);
do $$
declare
  t record;
  v_base jsonb;
  v_invio jsonb;
  r jsonb;
  r2 jsonb;
  n_offerte bigint;
begin
  select * into t from t_partner;
  v_base := jsonb_build_object('negozio_id', t.negozio, 'prodotto_id', t.prodotto, 'descrizione', 'Diretta',
    'prezzo', 1.5, 'prezzo_prima', null, 'solo_con_carta', false, 'valida_dal', public.oggi(),
    'valida_al', public.oggi() + 3, 'url_fonte', 'https://flegreosrl.it/offerte',
    'controlli', '{"prezzo_plausibile": true, "sconto_plausibile": null, "date_valide": true}'::jsonb);
  v_invio := jsonb_build_array(
    v_base || '{"riga": 1}',
    v_base || '{"riga": 2, "descrizione": "Senza prodotto", "prodotto_id": null}',
    v_base || '{"riga": 3, "descrizione": "Prezzo strano", "controlli": {"prezzo_plausibile": false}}',
    v_base || '{"riga": 4, "negozio_id": 999999}',
    v_base || '{"riga": 5, "prodotto_id": 999999}',
    v_base || '{"riga": 6}');
  r := public.registra_invii_partner(t.partner, t.chiave, v_invio);
  if (select string_agg(x ->> 'stato', ',' order by (x ->> 'riga')::int) from jsonb_array_elements(r) x)
     <> 'pubblicata,in_attesa,in_attesa,scartata,scartata,pubblicata' then raise exception 'FALLITO B5: %', r; end if;
  if r -> 1 ->> 'motivo_revisione' <> 'prodotto_id_mancante' or r -> 2 ->> 'motivo_revisione' <> 'controlli_falliti'
     or r -> 3 ->> 'codice' <> 'FORBIDDEN_STORE' or r -> 4 ->> 'codice' <> 'PRODUCT_NOT_FOUND' then
    raise exception 'FALLITO B5b: %', r; end if;
  if r -> 5 ->> 'invio_id' <> r -> 0 ->> 'invio_id' or not (r -> 5 ->> 'gia_ricevuta')::boolean then
    raise exception 'FALLITO B5c: riga ripetuta nello stesso invio %', r; end if;
  raise notice 'OK B5: invio misto pubblicato, in revisione o scartato riga per riga';

  select count(*) into n_offerte from public.offerte;
  r2 := public.registra_invii_partner(t.partner, t.chiave, v_invio);
  if (select count(*) from public.offerte) <> n_offerte or r2 -> 0 ->> 'offerta_id' <> r -> 0 ->> 'offerta_id'
     or r2 -> 1 ->> 'invio_id' <> r -> 1 ->> 'invio_id' then
    raise exception 'FALLITO B6: il ritentativo ha creato doppioni %', r2; end if;
  raise notice 'OK B6: ripetere lo stesso invio non crea doppioni';

  begin
    perform public.registra_invii_partner(t.partner, t.chiave, jsonb_build_array(
      v_base || '{"riga": 1, "descrizione": "Parziale"}', v_base || '{"riga": 2, "descrizione": "Parziale", "prezzo": -1}'));
    raise exception 'FALLITO B7: prezzo negativo accettato';
  exception when check_violation then null; end;
  if exists (select 1 from public.offerte where descrizione = 'Parziale') then raise exception 'FALLITO B7: invio a metà'; end if;
  raise notice 'OK B7: un invio con un errore non lascia niente a metà';

  update public.chiavi_api_partner set attiva = false where id = t.chiave;
  begin
    perform public.registra_invii_partner(t.partner, t.chiave, v_invio);
    raise exception 'FALLITO B8: chiave revocata accettata';
  exception when insufficient_privilege then null; end;
  raise notice 'OK B8: chiave revocata rifiutata';
end $$;
reset role;

-- 5. registra_spesa senza data: errore chiaro
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000009"}', false);
do $$ begin
  perform public.registra_spesa(1, '[{"offerta_id": 1, "confezioni": 1}]', null);
  raise exception 'FALLITO B9: data mancante accettata';
exception when invalid_parameter_value then raise notice 'OK B9: spesa senza data rifiutata con un errore chiaro';
end $$;
reset role;
\echo TEST ROBUSTEZZA PASSATI
