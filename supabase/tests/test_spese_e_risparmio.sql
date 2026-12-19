-- Test del tracciamento del risparmio (migrazione 20261219000000). Eseguire con esegui_test.sh.
\set ON_ERROR_STOP on

-- Dati di prova (come superutente, che salta la RLS): MD e Decò nella zona "Campi Flegrei".
insert into public.volantini (catena_id, zona_volantino_id, titolo, url_fonte, valido_dal, valido_al, stato)
select z.catena_id, z.id, 'Test risparmio ' || z.catena_id, 'https://example.org/' || z.catena_id,
       current_date - 3, current_date + 7, 'pubblicato'
from public.zone_volantino z where z.catena_id in ('md', 'deco') and z.nome = 'Campi Flegrei';

insert into public.prodotti (gruppo_id, marca, nome, quantita, formato)
select g.id, 'Test', x.nome, 0.5, '500 g'
from public.gruppi g, (values ('Risparmio P'), ('Risparmio Q'), ('Risparmio R'), ('Risparmio S')) x (nome)
where g.nome = 'Pasta di semola';

create temp table t_ids as
select (select id from public.prodotti where nome = 'Risparmio P') as p,
       (select id from public.prodotti where nome = 'Risparmio Q') as q,
       (select id from public.prodotti where nome = 'Risparmio R') as r,
       (select id from public.prodotti where nome = 'Risparmio S') as s,
       (select id from public.negozi where nome = 'MD Cappella') as md,
       (select id from public.negozi where nome = 'Decò Bacoli') as deco;
grant select on t_ids to authenticated, anon;

-- P: barrato sull'offerta stessa. Q: barrato solo da Decò. R: nessun barrato (mediana prezzi).
-- S: nascosta (errore confermato).
insert into public.offerte (volantino_id, catena_id, zona_volantino_id, prodotto_id, descrizione,
                            prezzo, prezzo_prima, valida_dal, valida_al, url_fonte, nascosta)
select v.id, v.catena_id, v.zona_volantino_id, x.prodotto, x.descr, x.prezzo, x.prima,
       current_date - 3, current_date + 7, v.url_fonte, x.nascosta
from public.volantini v
join (values
  ('md',   (select p from t_ids), 'P md',   1.00, 1.50, false),
  ('md',   (select q from t_ids), 'Q md',   2.00, null, false),
  ('deco', (select q from t_ids), 'Q deco', 3.00, 4.00, false),
  ('md',   (select r from t_ids), 'R md',   1.00, null, false),
  ('deco', (select r from t_ids), 'R deco', 1.40, null, false),
  ('md',   (select s from t_ids), 'S md',   1.00, null, true)
) x (catena, prodotto, descr, prezzo, prima, nascosta) on x.catena = v.catena_id
where v.titolo like 'Test risparmio %';

create temp view t_off as
select o.id, o.descrizione from public.offerte o where o.descrizione in ('P md', 'Q md', 'Q deco', 'R md', 'R deco', 'S md');
grant select on t_off to authenticated, anon;

-- 1. Prezzo di riferimento: le tre regole, nell'ordine
do $$ declare r record; begin
  select * into r from public.prezzo_riferimento((select id from t_off where descrizione = 'P md'));
  if r.valore <> 1.50 or r.fonte <> 'prezzo_barrato' then raise exception 'FALLITO R1: %', r; end if;
  select * into r from public.prezzo_riferimento((select id from t_off where descrizione = 'Q md'));
  if r.valore <> 4.00 or r.fonte <> 'barrato_zona' then raise exception 'FALLITO R2: %', r; end if;
  select * into r from public.prezzo_riferimento((select id from t_off where descrizione = 'R md'));
  if r.valore <> 1.20 or r.fonte <> 'media_zona' then raise exception 'FALLITO R3: %', r; end if;
  raise notice 'OK R: prezzo di riferimento barrato > barrato di zona > mediana di zona';
end $$;

-- 2. Anonimo non può registrare spese
set role anon;
select set_config('request.jwt.claims', '{}', false);
do $$ begin
  perform public.registra_spesa((select md from t_ids), '[]'::jsonb);
  raise exception 'FALLITO S1: anon registra una spesa';
exception when insufficient_privilege then raise notice 'OK S1: anon non registra spese';
end $$;
reset role;

-- 3. L'utente A registra la spesa: il server ricalcola totale e risparmio
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
do $$ declare r jsonb; r2 jsonb; begin
  r := public.registra_spesa(
    (select md from t_ids),
    jsonb_build_array(
      jsonb_build_object('offerta_id', (select id from t_off where descrizione = 'P md'), 'confezioni', 2),
      jsonb_build_object('offerta_id', (select id from t_off where descrizione = 'Q md'), 'confezioni', 1),
      jsonb_build_object('offerta_id', (select id from t_off where descrizione = 'R md'), 'confezioni', 1)),
    now(), 'telefono-1');
  -- P: (1,50−1,00)×2 = 1,00 · Q: 4,00−2,00 = 2,00 · R: 1,20−1,00 = 0,20
  if (r ->> 'totale')::numeric <> 5.00 or (r ->> 'risparmio')::numeric <> 3.20 then
    raise exception 'FALLITO S2: %', r; end if;
  if jsonb_array_length(r -> 'righe') <> 3 then raise exception 'FALLITO S2b: %', r; end if;

  -- Idempotenza: stesso id_client → stessa spesa, nessun doppione
  r2 := public.registra_spesa((select md from t_ids),
    jsonb_build_array(jsonb_build_object('offerta_id', (select id from t_off where descrizione = 'P md'), 'confezioni', 9)),
    now(), 'telefono-1');
  if r2 ->> 'id' <> r ->> 'id' or (select count(*) from public.spese) <> 1 then
    raise exception 'FALLITO S2c: ritentativo ha creato un doppione %', r2; end if;
  raise notice 'OK S2: spesa registrata (totale 5,00, risparmio 3,20) e idempotente';
end $$;

-- 4. Validazioni
do $$
declare
  v_md bigint := (select md from t_ids);
  v_deco_q bigint := (select id from t_off where descrizione = 'Q deco');
  v_p bigint := (select id from t_off where descrizione = 'P md');
  v_s bigint := (select id from t_off where descrizione = 'S md');
begin
  begin perform public.registra_spesa(v_md, jsonb_build_array(jsonb_build_object('offerta_id', v_deco_q, 'confezioni', 1)));
    raise exception 'FALLITO S3: offerta Decò registrata da MD';
  exception when invalid_parameter_value then raise notice 'OK S3: offerta di un''altra catena rifiutata'; end;

  begin perform public.registra_spesa(v_md, jsonb_build_array(jsonb_build_object('offerta_id', v_s, 'confezioni', 1)));
    raise exception 'FALLITO S4: offerta nascosta accettata';
  exception when no_data_found then raise notice 'OK S4: offerta nascosta rifiutata'; end;

  begin perform public.registra_spesa(v_md, jsonb_build_array(jsonb_build_object('offerta_id', v_p, 'confezioni', 1)),
                                      now() + interval '1 day');
    raise exception 'FALLITO S5: spesa nel futuro accettata';
  exception when invalid_parameter_value then raise notice 'OK S5: data nel futuro rifiutata'; end;

  begin perform public.registra_spesa(v_md, jsonb_build_array(jsonb_build_object('offerta_id', v_p, 'confezioni', 0)));
    raise exception 'FALLITO S6: zero confezioni accettate';
  exception when invalid_parameter_value then raise notice 'OK S6: confezioni fuori intervallo rifiutate'; end;

  begin perform public.registra_spesa(v_md, jsonb_build_array(
      jsonb_build_object('offerta_id', v_p, 'confezioni', 1), jsonb_build_object('offerta_id', v_p, 'confezioni', 1)));
    raise exception 'FALLITO S7: offerta ripetuta accettata';
  exception when invalid_parameter_value then raise notice 'OK S7: offerta ripetuta rifiutata'; end;

  begin perform public.registra_spesa(v_md, '{"offerta_id": 1}'::jsonb);
    raise exception 'FALLITO S8: righe non in array accettate';
  exception when invalid_parameter_value then raise notice 'OK S8: righe devono essere un array'; end;

  if (select count(*) from public.spese) <> 1 then raise exception 'FALLITO S9: spese parziali rimaste'; end if;
  raise notice 'OK S9: nessuna spesa parziale dopo gli errori';

  -- Scrittura diretta vietata: le cifre le decide solo il server
  begin
    insert into public.spese (utente_id, negozio_id, totale, risparmio)
    values (auth.uid(), v_md, 1, 999);
    raise exception 'FALLITO S10: insert diretto in spese';
  exception when insufficient_privilege then raise notice 'OK S10: insert diretto in spese vietato'; end;
end $$;

-- 5. Riepilogo del mese per A; B non vede nulla di A
do $$ declare r jsonb; begin
  r := public.riepilogo_risparmio();
  if (r ->> 'risparmio')::numeric <> 3.20 or (r ->> 'spese')::int <> 1 or (r ->> 'risparmio_totale')::numeric <> 3.20 then
    raise exception 'FALLITO S11: %', r; end if;
  r := public.riepilogo_risparmio((current_date - interval '2 months')::date);
  if (r ->> 'risparmio')::numeric <> 0 then raise exception 'FALLITO S11b: %', r; end if;
  raise notice 'OK S11: riepilogo del mese = 3,20 €';
end $$;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}', false);
do $$ declare r jsonb; begin
  if (select count(*) from public.spese) <> 0 or (select count(*) from public.righe_spesa) <> 0 then
    raise exception 'FALLITO S12: B vede le spese di A'; end if;
  r := public.riepilogo_risparmio();
  if (r ->> 'risparmio')::numeric <> 0 then raise exception 'FALLITO S12b: %', r; end if;
  delete from public.spese;  -- non tocca le spese di A
  raise notice 'OK S12: spese di altri utenti invisibili e intoccabili';
end $$;

-- 6. A cancella la propria spesa (diritto alla cancellazione): righe eliminate a cascata
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
do $$ begin
  if (select count(*) from public.spese) <> 1 then raise exception 'FALLITO S13: B ha cancellato la spesa di A'; end if;
  delete from public.spese;
  if (select count(*) from public.righe_spesa) <> 0 then raise exception 'FALLITO S13b: righe orfane'; end if;
  raise notice 'OK S13: l''utente cancella le proprie spese';
end $$;
reset role;

\echo TEST SPESE E RISPARMIO PASSATI
