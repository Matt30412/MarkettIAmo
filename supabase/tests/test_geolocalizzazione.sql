-- Geolocalizzazione: pacchetto_zona (raggio) e pacchetto_tragitto (corridoio), come anonimo.
\set ON_ERROR_STOP on
set role anon;
select set_config('request.jwt.claims', '{}', false);

-- G1. Coordinate non valide: errore chiaro, non un pacchetto vuoto.
do $$ begin
  begin perform public.pacchetto_zona(null, 14.05, 10); raise exception 'FALLITO: lat null accettata';
  exception when invalid_parameter_value then null; end;
  begin perform public.pacchetto_zona(140, 14.05, 10); raise exception 'FALLITO: lat 140 accettata';
  exception when invalid_parameter_value then null; end;
  begin perform public.pacchetto_tragitto(40.79, 14.05, 40.8, 'NaN', 3); raise exception 'FALLITO: NaN accettato';
  exception when invalid_parameter_value then null; end;
  raise notice 'OK G1: coordinate non valide rifiutate';
end $$;

-- G2. Raggio: tutti i negozi entro il raggio, ordinati per distanza, area restituita.
do $$ declare p jsonb; n jsonb; prec numeric := -1; begin
  p := public.pacchetto_zona(40.79781, 14.04969, 5);
  if p -> 'area' ->> 'tipo' <> 'vicino' or (p -> 'area' ->> 'raggio_km')::int <> 5 then
    raise exception 'FALLITO: area %', p -> 'area'; end if;
  if (p -> 'area' ->> 'lat')::numeric <> 40.798 then raise exception 'FALLITO: lat non arrotondata %', p -> 'area'; end if;
  if jsonb_array_length(p -> 'negozi') = 0 then raise exception 'FALLITO: nessun negozio nel raggio'; end if;
  for n in select * from jsonb_array_elements(p -> 'negozi') loop
    if (n ->> 'distanza_km')::numeric > 5 then raise exception 'FALLITO: negozio fuori raggio %', n; end if;
    if (n ->> 'distanza_km')::numeric < prec then raise exception 'FALLITO: ordine per distanza'; end if;
    prec := (n ->> 'distanza_km')::numeric;
  end loop;
  if (select count(*) from public.negozi where attivo
        and st_dwithin(posizione, st_setsrid(st_makepoint(14.050, 40.798), 4326)::geography, 5000))
     <> jsonb_array_length(p -> 'negozi') then raise exception 'FALLITO: negozi mancanti nel raggio'; end if;
  raise notice 'OK G2: raggio 5 km con % negozi', jsonb_array_length(p -> 'negozi');
end $$;

-- G3. Tragitto Fuorigrotta → Monte di Procida: solo negozi con deviazione <= 3 km, e tutti quelli giusti.
do $$ declare p jsonb; attesi int; begin
  p := public.pacchetto_tragitto(40.8268, 14.1935, 40.7978, 14.0497, 3);
  if p -> 'area' ->> 'tipo' <> 'tragitto' then raise exception 'FALLITO: area %', p -> 'area'; end if;
  if exists (select 1 from jsonb_array_elements(p -> 'negozi') n where (n ->> 'deviazione_km')::numeric > 3.01) then
    raise exception 'FALLITO: negozio troppo fuori strada'; end if;
  select count(*) into attesi from public.negozi n,
    lateral (select st_setsrid(st_makepoint(14.194, 40.827), 4326)::geography as pa,
                    st_setsrid(st_makepoint(14.050, 40.798), 4326)::geography as ar) q
  where n.attivo and (st_distance(q.pa, n.posizione) + st_distance(n.posizione, q.ar) - st_distance(q.pa, q.ar)) * 1.3 <= 3000;
  if attesi <> jsonb_array_length(p -> 'negozi') then
    raise exception 'FALLITO: attesi % negozi, arrivati %', attesi, jsonb_array_length(p -> 'negozi'); end if;
  if attesi = 0 then raise exception 'FALLITO: nessun negozio sul tragitto'; end if;
  raise notice 'OK G3: tragitto con % negozi sulla strada', attesi;
end $$;

-- G4. Tragitto lungo (Monte di Procida → Salerno, ~60 km): i negozi vicino alla partenza ci sono
--     (con il vecchio cerchio da 25 km attorno al punto medio sparivano).
do $$ declare p jsonb; begin
  p := public.pacchetto_tragitto(40.7978, 14.0497, 40.6824, 14.7681, 2);
  if not exists (select 1 from jsonb_array_elements(p -> 'negozi') n where (n ->> 'distanza_km')::numeric < 2) then
    raise exception 'FALLITO: mancano i negozi vicino alla partenza'; end if;
  raise notice 'OK G4: tragitto lungo con i negozi vicino alla partenza';
end $$;

-- G5. Oltre 100 km: rifiutato.
do $$ begin
  begin perform public.pacchetto_tragitto(40.7978, 14.0497, 41.9, 12.5, 3); raise exception 'FALLITO: Roma accettata';
  exception when invalid_parameter_value then raise notice 'OK G5: tragitto oltre 100 km rifiutato'; end;
end $$;
reset role;
\echo TEST GEOLOCALIZZAZIONE PASSATI
