-- Geolocalizzazione: il server riceve esattamente l'area scelta nell'app.
--
--   * pacchetto_zona(lat, lng, raggio_km)            "vicino a me": cerchio attorno al punto (GPS, indirizzo, comune)
--   * pacchetto_tragitto(partenza, arrivo, deviazione) "sul tragitto": i negozi a pochi km di strada in più
--
-- Prima il tragitto veniva chiesto come un cerchio attorno al punto medio, tagliato a 25 km: sui
-- tragitti lunghi i negozi vicino a partenza e arrivo sparivano. Ora il corridoio lo calcola PostGIS.
--
-- Privacy: le coordinate sono arrotondate a 3 decimali (~100 m) e non vengono salvate da nessuna parte.
-- Coordinate fuori scala o mancanti vengono rifiutate (22023) invece di restituire un pacchetto vuoto.

-- Stessa stima dell'app (mobile/src/lib/posizione.ts, FATTORE_STRADA): km di strada ≈ linea d'aria × 1,3.
create or replace function public.fattore_strada() returns numeric
  language sql immutable parallel safe
  return 1.3;

create or replace function public.punto_valido(lat double precision, lng double precision) returns geography
  language plpgsql immutable parallel safe as $$
begin
  if lat is null or lng is null or lat not between -90 and 90 or lng not between -180 and 180
     or lat = 'NaN'::double precision or lng = 'NaN'::double precision then
    raise exception 'Coordinate non valide (lat %, lng %)', lat, lng using errcode = '22023';
  end if;
  return st_setsrid(st_makepoint(round(lng::numeric, 3), round(lat::numeric, 3)), 4326)::geography;
end $$;

-- Tutto quello che serve all'app per un insieme di negozi: negozi (con distanza dalla partenza e, sul
-- tragitto, deviazione in km di strada), catene, offerte valide in quei negozi, prodotti, gruppi,
-- disclaimer e versione. Ogni offerta ha url_fonte; nessun campo immagine; mai offerte solo con carta.
create or replace function public.componi_pacchetto(
  p_negozi bigint[], p_partenza geography, p_arrivo geography, p_area jsonb
) returns jsonb
  language sql stable set search_path = public as $$
  with vicini as (
    select n.*,
           st_distance(n.posizione, p_partenza) / 1000.0 as distanza_km,
           case when p_arrivo is null then null else
             greatest(0, st_distance(p_partenza, n.posizione) + st_distance(n.posizione, p_arrivo)
                         - st_distance(p_partenza, p_arrivo)) / 1000.0 * fattore_strada()
           end as deviazione_km
    from negozi n
    where n.attivo and n.id = any(p_negozi)
  ),
  valide as (
    select o.* from offerte o
    where not o.nascosta and current_date between o.valida_dal and o.valida_al
      -- Decisione di prodotto (M, 2026-12-19): niente offerte valide solo con la carta fedeltà.
      and not o.solo_con_carta
      and (
        (o.negozio_id is not null and exists (select 1 from vicini v where v.id = o.negozio_id))
        or
        (o.negozio_id is null and exists (
          select 1 from vicini v
          where v.catena_id = o.catena_id
            and (o.zona_volantino_id is null or v.zona_volantino_id = o.zona_volantino_id)
        ))
      )
  )
  select jsonb_build_object(
    'versione', versione_dati(),
    'generato_il', now(),
    'area', p_area,
    'disclaimer', disclaimer_corrente(),
    'negozi', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', v.id, 'catena_id', v.catena_id, 'nome', v.nome, 'indirizzo', v.indirizzo,
        'comune', v.comune, 'zona_volantino_id', v.zona_volantino_id,
        'lat', st_y(v.posizione::geometry), 'lng', st_x(v.posizione::geometry),
        'distanza_km', round(v.distanza_km::numeric, 2),
        'deviazione_km', round(v.deviazione_km::numeric, 2)
      ) order by coalesce(v.deviazione_km, v.distanza_km), v.distanza_km) from vicini v), '[]'::jsonb),
    'catene', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome) order by c.nome)
      from catene c where c.id in (select catena_id from vicini)), '[]'::jsonb),
    'offerte', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id, 'prodotto_id', o.prodotto_id, 'catena_id', o.catena_id,
        'zona_volantino_id', o.zona_volantino_id, 'negozio_id', o.negozio_id,
        'origine', o.origine, 'descrizione', o.descrizione,
        'prezzo', o.prezzo, 'prezzo_prima', o.prezzo_prima, 'solo_con_carta', o.solo_con_carta,
        'condizioni', o.condizioni, 'valida_dal', o.valida_dal, 'valida_al', o.valida_al,
        'url_fonte', o.url_fonte, 'pagina_volantino', o.pagina_volantino,
        'segnala_errore', jsonb_build_object('rpc', 'segnala_errore', 'offerta_id', o.id)
      ) order by o.catena_id, o.prezzo) from valide o), '[]'::jsonb),
    'prodotti', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'gruppo_id', p.gruppo_id, 'marca', p.marca, 'nome', p.nome,
        'quantita', p.quantita, 'formato', p.formato))
      from prodotti p where p.id in (select prodotto_id from valide)), '[]'::jsonb),
    'gruppi', coalesce((
      select jsonb_agg(jsonb_build_object('id', g.id, 'nome', g.nome, 'unita', g.unita))
      from gruppi g where g.id in (
        select p.gruppo_id from prodotti p where p.id in (select prodotto_id from valide))), '[]'::jsonb)
  );
$$;

-- "Vicino a me": stessa firma di prima (le app già installate continuano a funzionare).
create or replace function public.pacchetto_zona(
  lat double precision, lng double precision, raggio_km int default 10
) returns jsonb
  language plpgsql stable set search_path = public as $$
declare
  v_punto geography := punto_valido(lat, lng);
  v_raggio int := least(greatest(coalesce(raggio_km, 10), 1), 25);
begin
  return componi_pacchetto(
    array(select n.id from negozi n where n.attivo and st_dwithin(n.posizione, v_punto, v_raggio * 1000)),
    v_punto, null,
    jsonb_build_object('tipo', 'vicino',
                       'lat', st_y(v_punto::geometry), 'lng', st_x(v_punto::geometry), 'raggio_km', v_raggio));
end $$;

-- "Sul tragitto": i negozi per cui passare costa al massimo `deviazione_km` di strada in più.
-- Condizione esatta (un'ellisse con fuochi partenza e arrivo): d(P,N) + d(N,A) - d(P,A) <= deviazione / 1,3.
-- Prima un filtro con l'indice: l'ellisse sta tutta entro il suo semiasse minore dal segmento P-A.
create or replace function public.pacchetto_tragitto(
  lat_partenza double precision, lng_partenza double precision,
  lat_arrivo double precision, lng_arrivo double precision,
  deviazione_km numeric default 3
) returns jsonb
  language plpgsql stable set search_path = public as $$
declare
  v_p geography := punto_valido(lat_partenza, lng_partenza);
  v_a geography := punto_valido(lat_arrivo, lng_arrivo);
  v_dev numeric := least(greatest(coalesce(deviazione_km, 3), 0.5), 15);
  v_l double precision := st_distance(v_p, v_a);             -- metri in linea d'aria
  v_x double precision := v_dev * 1000 / fattore_strada();   -- metri in più concessi, in linea d'aria
  v_semiasse double precision := sqrt(2 * v_l * v_x + v_x * v_x) / 2;
begin
  if v_l > 100000 then
    raise exception 'Tragitto troppo lungo (% km, massimo 100)', round((v_l / 1000)::numeric) using errcode = '22023';
  end if;
  return componi_pacchetto(
    array(
      select n.id from negozi n
      where n.attivo
        and st_dwithin(n.posizione, st_makeline(v_p::geometry, v_a::geometry)::geography, v_semiasse + 50)
        and st_distance(v_p, n.posizione) + st_distance(n.posizione, v_a) - v_l <= v_x
    ),
    v_p, v_a,
    jsonb_build_object('tipo', 'tragitto',
                       'partenza', jsonb_build_object('lat', st_y(v_p::geometry), 'lng', st_x(v_p::geometry)),
                       'arrivo', jsonb_build_object('lat', st_y(v_a::geometry), 'lng', st_x(v_a::geometry)),
                       'deviazione_km', v_dev));
end $$;

revoke execute on function public.componi_pacchetto(bigint[], geography, geography, jsonb) from public;
revoke execute on function public.punto_valido(double precision, double precision) from public;
grant execute on function public.componi_pacchetto(bigint[], geography, geography, jsonb) to anon, authenticated;
grant execute on function public.punto_valido(double precision, double precision) to anon, authenticated;
grant execute on function public.fattore_strada() to anon, authenticated;
grant execute on function public.pacchetto_zona(double precision, double precision, int) to anon, authenticated;
grant execute on function public.pacchetto_tragitto(
  double precision, double precision, double precision, double precision, numeric) to anon, authenticated;
