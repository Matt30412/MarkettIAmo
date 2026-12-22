-- Test dei requisiti fissi. Eseguire con: supabase/tests/esegui_test.sh
\set ON_ERROR_STOP on
grant select on all tables in schema public to anon, authenticated;
grant insert on public.segnalazioni, public.accettazioni_disclaimer, public.voci_lista to authenticated;
grant usage on all sequences in schema public to authenticated;

-- Dati di prova (come service role, che salta la RLS)
insert into public.volantini (catena_id, titolo, url_fonte, valido_dal, valido_al, stato)
values ('crai', 'Sconti sotto l''albero', 'https://crai.it/negozi-e-volantini/6240-crai-extra-flli-scotto',
        current_date - 1, current_date + 6, 'pubblicato');
insert into public.prodotti (gruppo_id, marca, nome, quantita, formato)
select id, 'Barilla', 'Spaghetti n.5', 0.5, '500 g' from public.gruppi where nome = 'Pasta di semola';
insert into public.offerte (volantino_id, catena_id, prodotto_id, descrizione, prezzo, prezzo_prima,
                            valida_dal, valida_al, url_fonte, pagina_volantino)
select v.id, 'crai', p.id, 'Barilla Spaghetti n.5 500 g', 0.89, 1.29, current_date - 1, current_date + 6,
       v.url_fonte || '#pagina=3', 3
from public.volantini v, public.prodotti p limit 1;
insert into public.pubblicazioni (volantino_id) select id from public.volantini limit 1;

-- 1. url_fonte obbligatorio
do $$ begin
  begin
    insert into public.offerte (volantino_id, catena_id, prodotto_id, descrizione, prezzo, valida_dal, valida_al, url_fonte)
    select volantino_id, catena_id, prodotto_id, 'x', 1, current_date, current_date, null from public.offerte limit 1;
    raise exception 'FALLITO: offerta senza url_fonte accettata';
  exception when not_null_violation then raise notice 'OK 1: url_fonte obbligatorio';
  end;
  begin
    insert into public.offerte (volantino_id, catena_id, prodotto_id, descrizione, prezzo, valida_dal, valida_al, url_fonte)
    select volantino_id, catena_id, prodotto_id, 'x', 1, current_date, current_date, 'javascript:alert(1)' from public.offerte limit 1;
    raise exception 'FALLITO: url_fonte non https accettato';
  exception when check_violation then raise notice 'OK 1b: url_fonte deve essere https';
  end;
end $$;

-- 2. Nessuna colonna immagine nelle tabelle pubblicate
do $$ begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name in ('offerte', 'catene', 'prodotti', 'negozi')
               and column_name ~* '(immagin|image|foto|logo|img|thumb)') then
    raise exception 'FALLITO: colonna immagine in una tabella pubblicata';
  end if;
  raise notice 'OK 2: nessuna colonna immagine nelle tabelle pubblicate';
end $$;

-- 3. pacchetto_zona (come anonimo) contiene disclaimer, url_fonte, segnala_errore
set role anon;
select set_config('request.jwt.claims', '{}', false);
do $$ declare p jsonb; begin
  p := public.pacchetto_zona(40.7975, 14.0495, 10);
  if p -> 'disclaimer' ->> 'testo' not ilike '%non si assume alcuna responsabilit%' then
    raise exception 'FALLITO: disclaimer mancante'; end if;
  if jsonb_array_length(p -> 'offerte') <> 1 then raise exception 'FALLITO: attesa 1 offerta, %', p -> 'offerte'; end if;
  if p -> 'offerte' -> 0 ->> 'url_fonte' is null then raise exception 'FALLITO: url_fonte mancante'; end if;
  if p -> 'offerte' -> 0 -> 'segnala_errore' is null then raise exception 'FALLITO: segnala_errore mancante'; end if;
  if p::text ~* '(immagin|image|foto|logo)' then raise exception 'FALLITO: immagini nel pacchetto'; end if;
  if jsonb_array_length(p -> 'negozi') < 20 then raise exception 'FALLITO: pochi negozi %', jsonb_array_length(p -> 'negozi'); end if;
  if p -> 'negozi' -> 0 ->> 'nome' <> 'Crai Extra F.lli Scotto' and p -> 'negozi' -> 0 ->> 'nome' <> 'MD Cappella' then
    raise exception 'FALLITO: ordine per distanza %', p -> 'negozi' -> 0; end if;
  raise notice 'OK 3: pacchetto_zona con % negozi, disclaimer, url_fonte e segnala_errore', jsonb_array_length(p -> 'negozi');
end $$;

-- 4. Anonimo senza accesso non può segnalare né leggere lo staging
do $$ begin
  begin perform public.segnala_errore(1, 'prezzo'); raise exception 'FALLITO: segnalazione senza utente';
  exception when insufficient_privilege or invalid_authorization_specification then
    raise notice 'OK 4: serve un utente per segnalare'; end;
  if (select count(*) from public.volantini) <> 0 then raise exception 'FALLITO: staging visibile ad anon'; end if;
  raise notice 'OK 4b: staging non visibile al pubblico';
end $$;
reset role;

-- 5. Utente segnala; non può segnalare due volte la stessa offerta; vede solo le sue
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', false);
do $$ declare r jsonb; begin
  r := public.segnala_errore((select id from public.offerte limit 1), 'prezzo', 'In negozio costa 0,99', 0.99);
  if r ->> 'stato' <> 'aperta' then raise exception 'FALLITO: %', r; end if;
  begin perform public.segnala_errore((select id from public.offerte limit 1), 'prezzo');
    raise exception 'FALLITO: doppia segnalazione accettata';
  exception when unique_violation then raise notice 'OK 5: segnalazione creata, doppione rifiutato'; end;
  begin perform public.risolvi_segnalazione(1, 'confermata');
    raise exception 'FALLITO: utente normale risolve segnalazioni';
  exception when insufficient_privilege then raise notice 'OK 5b: solo admin risolve'; end;
end $$;
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', false);
do $$ begin
  if (select count(*) from public.segnalazioni) <> 0 then raise exception 'FALLITO: vede segnalazioni altrui'; end if;
  raise notice 'OK 5c: segnalazioni altrui non visibili';
end $$;

-- 6. Admin conferma → offerta nascosta al pubblico, versione aumentata
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333","app_metadata":{"role":"admin"}}', false);
do $$ declare v0 bigint := public.versione_dati(); begin
  if (select count(*) from public.coda_segnalazioni) <> 1 then raise exception 'FALLITO: coda vuota'; end if;
  perform public.risolvi_segnalazione((select id from public.segnalazioni limit 1), 'confermata', 'Prezzo letto male');
  if public.versione_dati() <= v0 then raise exception 'FALLITO: versione non aumentata'; end if;
  raise notice 'OK 6: segnalazione confermata, versione % -> %', v0, public.versione_dati();
end $$;
reset role;
set role anon;
select set_config('request.jwt.claims', '{}', false);
do $$ begin
  if jsonb_array_length(public.pacchetto_zona(40.7975, 14.0495, 10) -> 'offerte') <> 0 then
    raise exception 'FALLITO: offerta segnalata ancora visibile'; end if;
  raise notice 'OK 6b: offerta con errore confermato nascosta';
end $$;
reset role;
-- 7. Sicurezza: inserimento diretto in segnalazioni non può retrodatare né precompilare l'esito
select set_config('test.offerta', (select min(id)::text from public.offerte), false);
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-4444-444444444444"}', false);
do $$ declare r record; begin
  insert into public.segnalazioni (offerta_id, utente_id, motivo, stato, creata_il, esito_nota, risolta_il, risolta_da)
  values (current_setting('test.offerta')::bigint, auth.uid(), 'altro', 'aperta',
          now() - interval '2 days', 'finto', now(), gen_random_uuid());
  select * into r from public.segnalazioni where utente_id = auth.uid();
  if r.creata_il < now() - interval '1 minute' then raise exception 'FALLITO: segnalazione retrodatata'; end if;
  if r.esito_nota is not null or r.risolta_il is not null or r.risolta_da is not null then
    raise exception 'FALLITO: campi esito precompilati dal client'; end if;
  raise notice 'OK 7: segnalazione diretta normalizzata (data del server, esito vuoto)';
end $$;

-- 7b. Il limite di 20 al giorno vale anche per gli inserimenti diretti retrodatati
do $$ declare o bigint; n int := 0; begin
  -- servono offerte diverse (una sola segnalazione aperta per offerta): se ne creano 25 come admin
  reset role;
  for i in 1..25 loop
    insert into public.offerte (volantino_id, catena_id, prodotto_id, descrizione, prezzo, valida_dal, valida_al, url_fonte)
    select volantino_id, catena_id, prodotto_id, 'limite ' || i, 1, current_date, current_date, url_fonte
    from public.offerte limit 1;
  end loop;
  set role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"55555555-5555-5555-5555-555555555555"}', false);
  for o in select id from public.offerte where descrizione like 'limite %' loop
    begin
      insert into public.segnalazioni (offerta_id, utente_id, motivo, creata_il)
      values (o, auth.uid(), 'altro', now() - interval '3 days');
      n := n + 1;
    exception when raise_exception then exit;
    end;
  end loop;
  if n <> 20 then raise exception 'FALLITO: inserite % segnalazioni, limite 20', n; end if;
  raise notice 'OK 7b: limite giornaliero non aggirabile retrodatando';
end $$;
reset role;

-- 8. Permessi: anon non esegue funzioni non concesse; PostGIS fuori da public
do $$ begin
  if has_function_privilege('anon', 'public.segnala_errore(bigint,text,text,numeric)', 'execute') then
    raise exception 'FALLITO: anon può eseguire segnala_errore'; end if;
  if has_function_privilege('anon', 'public.risolvi_segnalazione(bigint,text,text)', 'execute') then
    raise exception 'FALLITO: anon può eseguire risolvi_segnalazione'; end if;
  if exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'spatial_ref_sys') then
    raise exception 'FALLITO: spatial_ref_sys esposta in public'; end if;
  if exists (select 1 from pg_tables where schemaname = 'public' and not rowsecurity) then
    raise exception 'FALLITO: tabella in public senza RLS: %',
      (select string_agg(tablename, ', ') from pg_tables where schemaname = 'public' and not rowsecurity); end if;
  raise notice 'OK 8: permessi delle funzioni ristretti, nessuna tabella public senza RLS';
end $$;

-- 9. Disclaimer: data decisa dal server, versione deve esistere
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', false);
do $$ begin
  insert into public.accettazioni_disclaimer (versione, accettato_il) values (1, '2000-01-01');
  if (select accettato_il from public.accettazioni_disclaimer where versione = 1) < now() - interval '1 minute' then
    raise exception 'FALLITO: data di accettazione decisa dal client'; end if;
  begin insert into public.accettazioni_disclaimer (versione) values (999);
    raise exception 'FALLITO: accettata versione inesistente';
  exception when foreign_key_violation then null; end;
  raise notice 'OK 9: accettazione del disclaimer con data del server e versione valida';
end $$;
reset role;

-- 10. Le modifiche alle offerte finiscono nel registro, leggibile solo dagli admin
do $$ begin
  if (select count(*) from public.registro_offerte where operazione = 'UPDATE') < 1 then
    raise exception 'FALLITO: modifica offerta non registrata'; end if;
end $$;
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', false);
do $$ begin
  if (select count(*) from public.registro_offerte) <> 0 then raise exception 'FALLITO: registro visibile a utenti'; end if;
  raise notice 'OK 10: registro delle offerte scritto e riservato agli admin';
end $$;
reset role;
\echo TUTTI I TEST PASSATI
