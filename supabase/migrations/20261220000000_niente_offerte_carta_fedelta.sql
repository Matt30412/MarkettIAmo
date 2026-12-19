-- Niente offerte "solo con carta fedeltà" nell'app (decisione di M, 2026-12-19).
--
-- Le righe restano nel database (il volantino le contiene e la revisione deve vederle), ma
-- pacchetto_zona non le restituisce più: nessun client, vecchio o nuovo, può mostrarle.
-- Il campo 'solo_con_carta' resta nella risposta (sempre false) per compatibilità con le app già installate.

create or replace function public.pacchetto_zona(
  lat double precision, lng double precision, raggio_km int default 10
) returns jsonb
  language sql stable set search_path = public as $$
  with punto as (
    -- posizione arrotondata (~100 m): non serve più precisione e non viene salvata
    select st_setsrid(st_makepoint(round(lng::numeric, 3), round(lat::numeric, 3)), 4326)::geography as g
  ),
  vicini as (
    select n.*, st_distance(n.posizione, p.g) / 1000.0 as distanza_km
    from negozi n, punto p
    where n.attivo and st_dwithin(n.posizione, p.g, least(greatest(raggio_km, 1), 25) * 1000)
  ),
  valide as (
    select o.* from offerte o
    where not o.nascosta and current_date between o.valida_dal and o.valida_al
      -- Decisione di prodotto (M, 2026-12-19): niente offerte valide solo con la carta fedeltà.
      and not o.solo_con_carta
      and (
        (o.negozio_id is not null and exists (
          select 1 from vicini v where v.id = o.negozio_id
        ))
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
    'disclaimer', disclaimer_corrente(),
    'negozi', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', v.id, 'catena_id', v.catena_id, 'nome', v.nome, 'indirizzo', v.indirizzo,
        'comune', v.comune, 'zona_volantino_id', v.zona_volantino_id,
        'lat', st_y(v.posizione::geometry), 'lng', st_x(v.posizione::geometry),
        'distanza_km', round(v.distanza_km::numeric, 2)
      ) order by v.distanza_km) from vicini v), '[]'::jsonb),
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
-- Stessa regola per le spese registrate: un'offerta solo con carta non "vale" in nessun negozio, quindi
-- registra_spesa la rifiuta e prezzo_riferimento non la usa per il prezzo di zona.
create or replace function public.offerta_valida_in_negozio(o public.offerte, n public.negozi)
returns boolean
  language sql immutable parallel safe
  return not o.solo_con_carta and case
    when o.negozio_id is not null then o.negozio_id = n.id
    else o.catena_id = n.catena_id
         and (o.zona_volantino_id is null or o.zona_volantino_id = n.zona_volantino_id)
  end;
