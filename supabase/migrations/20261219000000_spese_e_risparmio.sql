-- SuperMarkettiamo – tracciamento del risparmio ("questo mese hai risparmiato X €").
--
-- Il confronto della lista gira sul telefono (ARCHITETTURA.md, D5). Quando l'utente conferma
-- "ho fatto la spesa qui", l'app registra le offerte comprate con `registra_spesa`. Il server NON
-- si fida delle cifre del client: rilegge prezzi e date dalle offerte pubblicate e ricalcola il
-- prezzo di riferimento con la stessa regola dell'app (mobile/src/lib/riferimento.ts):
--   1. prezzo barrato dell'offerta comprata;
--   2. mediana dei prezzi barrati dello stesso prodotto nelle offerte valide quel giorno nei
--      negozi entro 10 km dal negozio della spesa;
--   3. mediana dei prezzi in offerta dello stesso prodotto negli stessi negozi;
--   altrimenti nessun riferimento e risparmio 0. Il risparmio di una riga non è mai negativo.
-- Differenza voluta con l'app: qui il riferimento è sempre per prodotto esatto (si registra un
-- acquisto concreto), mentre l'app per le voci "qualsiasi marca" usa l'intero gruppo.
--
-- Privacy: le spese sono dati personali. Ognuno vede e cancella solo le proprie (RLS); nessuno,
-- nemmeno l'utente, può scriverle direttamente: si passa solo dalla RPC, che valida tutto.

-- ---------------------------------------------------------------------------
-- Tabelle
-- ---------------------------------------------------------------------------

create table public.spese (
  id bigint generated always as identity primary key,
  utente_id uuid not null,
  negozio_id bigint not null references public.negozi,
  registrata_il timestamptz not null default now(),
  totale numeric(10, 2) not null check (totale >= 0),
  risparmio numeric(10, 2) not null check (risparmio >= 0),
  -- id generato dal telefono: rende idempotente la sincronizzazione (ritentativi offline).
  id_client text check (id_client is null or length(id_client) between 1 and 64),
  creata_il timestamptz not null default now(),
  unique (utente_id, id_client)
);
create index on public.spese (utente_id, registrata_il desc);

create table public.righe_spesa (
  id bigint generated always as identity primary key,
  spesa_id bigint not null references public.spese on delete cascade,
  -- set null: se un'offerta viene eliminata dall'admin la spesa dell'utente resta valida.
  offerta_id bigint references public.offerte on delete set null,
  prodotto_id bigint not null references public.prodotti,
  descrizione text not null,
  confezioni int not null check (confezioni between 1 and 20),
  prezzo_pagato numeric(10, 2) not null check (prezzo_pagato > 0),
  prezzo_riferimento numeric(10, 2) check (prezzo_riferimento is null or prezzo_riferimento > 0),
  fonte_riferimento text check (fonte_riferimento in ('prezzo_barrato', 'barrato_zona', 'media_zona')),
  risparmio numeric(10, 2) not null check (risparmio >= 0),
  check ((prezzo_riferimento is null) = (fonte_riferimento is null))
);
create index on public.righe_spesa (spesa_id);

-- ---------------------------------------------------------------------------
-- Funzioni
-- ---------------------------------------------------------------------------

-- Un'offerta vale in un negozio se è diretta per quel negozio (partner) oppure è della sua catena
-- e della sua zona volantino (o di tutta la catena). Stessa regola di `offertaValidaPerNegozio`.
-- Decisione di prodotto (M, 2026-12-19): le offerte solo con carta fedeltà non valgono in nessun
-- negozio. Restano nel database per la revisione, ma l'app non le vede, registra_spesa le rifiuta e
-- il prezzo di zona non le conta. È l'unico punto del database dove sta questa regola.
create or replace function public.offerta_valida_in_negozio(o public.offerte, n public.negozi)
returns boolean
  language sql immutable parallel safe
  return not o.solo_con_carta and case
    when o.negozio_id is not null then o.negozio_id = n.id
    else o.catena_id = n.catena_id
         and (o.zona_volantino_id is null or o.zona_volantino_id = n.zona_volantino_id)
  end;

-- Prezzo di riferimento di un'offerta nel giorno indicato (vedi regola in testa al file).
-- p_negozio_id: il negozio dove si compra; se manca si usa il negozio diretto dell'offerta o,
-- per le offerte di catena, il primo negozio compatibile (va bene solo in un'area piccola).
create or replace function public.prezzo_riferimento(
  p_offerta_id bigint, p_giorno date default public.oggi(), p_negozio_id bigint default null
) returns table (valore numeric, fonte text)
  language sql stable set search_path = public, extensions as $$
  with scelta as (
    select o.prezzo_prima, o.prodotto_id, n.posizione
    from offerte o
    join lateral (
      select n.* from negozi n
      where n.attivo and offerta_valida_in_negozio(o, n)
        and (p_negozio_id is null or n.id = p_negozio_id)
      order by n.id limit 1
    ) n on true
    where o.id = p_offerta_id
  ),
  zona as (
    select z.prezzo, z.prezzo_prima
    from scelta s
    join offerte z on z.prodotto_id = s.prodotto_id
    where not z.nascosta and p_giorno between z.valida_dal and z.valida_al
      and exists (
        select 1 from negozi n
        where n.attivo and offerta_valida_in_negozio(z, n)
          and st_dwithin(n.posizione, s.posizione, 10000)
      )
  ),
  candidati (priorita, valore, fonte) as (
    select 1, s.prezzo_prima, 'prezzo_barrato' from scelta s where s.prezzo_prima is not null
    union all
    select 2, percentile_cont(0.5) within group (order by z.prezzo_prima)::numeric(10, 2), 'barrato_zona'
      from zona z where z.prezzo_prima is not null having count(*) > 0
    union all
    select 3, percentile_cont(0.5) within group (order by z.prezzo)::numeric(10, 2), 'media_zona'
      from zona z having count(*) > 0
  )
  select c.valore, c.fonte from candidati c order by c.priorita limit 1;
$$;

-- Registra una spesa dell'utente corrente.
--   p_righe: [{"offerta_id": 123, "confezioni": 2}, ...] (1–100 righe, un'offerta una volta sola)
--   p_registrata_il: quando è stata fatta (l'app può sincronizzare in ritardo, fino a 7 giorni)
--   p_id_client: id della spesa sul telefono; ripetere la chiamata restituisce la stessa spesa.
create or replace function public.registra_spesa(
  p_negozio_id bigint,
  p_righe jsonb,
  p_registrata_il timestamptz default now(),
  p_id_client text default null
) returns jsonb
  language plpgsql security definer set search_path = public as $$
declare
  v_utente uuid := auth.uid();
  v_negozio negozi;
  v_giorno date;
  v_spesa_id bigint;
  v_esistente bigint;
  v_riga jsonb;
  v_offerta offerte;
  v_conf int;
  v_rif record;
  v_risp numeric(10, 2);
begin
  if v_utente is null then
    raise exception 'Serve un accesso (anche anonimo) per registrare una spesa' using errcode = '28000';
  end if;

  -- Le registrazioni dello stesso utente si mettono in fila: due invii simultanei della stessa spesa
  -- non danno errore né doppioni, e il limite giornaliero non si aggira.
  perform pg_advisory_xact_lock(hashtextextended('spese:' || v_utente, 0));

  if p_id_client is not null then
    select id into v_esistente from spese where utente_id = v_utente and id_client = p_id_client;
    if v_esistente is not null then
      return riepilogo_spesa(v_esistente);
    end if;
  end if;

  if p_registrata_il is null or p_registrata_il > now() + interval '5 minutes' or p_registrata_il < now() - interval '7 days' then
    raise exception 'Data della spesa non valida' using errcode = '22023';
  end if;
  if jsonb_typeof(p_righe) is distinct from 'array'
     or jsonb_array_length(p_righe) not between 1 and 100 then
    raise exception 'Servono da 1 a 100 righe' using errcode = '22023';
  end if;
  if (select count(distinct r ->> 'offerta_id') from jsonb_array_elements(p_righe) r)
     <> jsonb_array_length(p_righe) then
    raise exception 'Ogni offerta va indicata una sola volta' using errcode = '22023';
  end if;
  -- Anti-abuso, come per le segnalazioni.
  if (select count(*) from spese where utente_id = v_utente and creata_il > now() - interval '1 day') >= 20 then
    raise exception 'Limite di spese giornaliere raggiunto' using errcode = 'P0001';
  end if;

  select * into v_negozio from negozi where id = p_negozio_id and attivo;
  if not found then
    raise exception 'Negozio % non trovato', p_negozio_id using errcode = 'P0002';
  end if;
  v_giorno := (p_registrata_il at time zone 'Europe/Rome')::date;

  insert into spese (utente_id, negozio_id, registrata_il, totale, risparmio, id_client)
  values (v_utente, p_negozio_id, p_registrata_il, 0, 0, p_id_client)
  returning id into v_spesa_id;

  for v_riga in select * from jsonb_array_elements(p_righe) loop
    begin
      v_conf := (v_riga ->> 'confezioni')::int;
      select * into v_offerta from offerte where id = (v_riga ->> 'offerta_id')::bigint and not nascosta;
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'Riga non valida: %', v_riga using errcode = '22023';
    end;
    if v_conf is null or v_conf not between 1 and 20 then
      raise exception 'Confezioni non valide: %', v_riga using errcode = '22023';
    end if;
    if v_offerta.id is null then
      raise exception 'Offerta % non trovata', v_riga ->> 'offerta_id' using errcode = 'P0002';
    end if;
    if not offerta_valida_in_negozio(v_offerta, v_negozio) then
      raise exception 'L''offerta % non vale nel negozio %', v_offerta.id, p_negozio_id using errcode = '22023';
    end if;
    if v_giorno not between v_offerta.valida_dal and v_offerta.valida_al then
      raise exception 'L''offerta % non era valida il %', v_offerta.id, v_giorno using errcode = '22023';
    end if;

    select * into v_rif from prezzo_riferimento(v_offerta.id, v_giorno, p_negozio_id);
    v_risp := coalesce(greatest(v_rif.valore - v_offerta.prezzo, 0) * v_conf, 0);

    insert into righe_spesa (spesa_id, offerta_id, prodotto_id, descrizione, confezioni,
                             prezzo_pagato, prezzo_riferimento, fonte_riferimento, risparmio)
    values (v_spesa_id, v_offerta.id, v_offerta.prodotto_id, v_offerta.descrizione, v_conf,
            v_offerta.prezzo, v_rif.valore, v_rif.fonte, v_risp);
    v_offerta := null;
  end loop;

  update spese s
     set totale = t.totale, risparmio = t.risparmio
    from (select sum(prezzo_pagato * confezioni) as totale, sum(risparmio) as risparmio
            from righe_spesa where spesa_id = v_spesa_id) t
   where s.id = v_spesa_id;

  return riepilogo_spesa(v_spesa_id);
end $$;

-- Una spesa con le sue righe, in JSON. Uso interno (chiamata da registra_spesa).
create or replace function public.riepilogo_spesa(p_spesa_id bigint) returns jsonb
  language sql stable set search_path = public as $$
  select jsonb_build_object(
    'id', s.id, 'id_client', s.id_client, 'negozio_id', s.negozio_id,
    'registrata_il', s.registrata_il, 'totale', s.totale, 'risparmio', s.risparmio,
    'righe', coalesce((
      select jsonb_agg(jsonb_build_object(
        'offerta_id', r.offerta_id, 'prodotto_id', r.prodotto_id, 'descrizione', r.descrizione,
        'confezioni', r.confezioni, 'prezzo_pagato', r.prezzo_pagato,
        'prezzo_riferimento', r.prezzo_riferimento, 'fonte_riferimento', r.fonte_riferimento,
        'risparmio', r.risparmio) order by r.id)
      from righe_spesa r where r.spesa_id = s.id), '[]'::jsonb)
  )
  from spese s where s.id = p_spesa_id;
$$;

-- Il contatore della home: risparmio del mese (calendario di Roma) e da sempre, per l'utente corrente.
create or replace function public.riepilogo_risparmio(p_mese date default null) returns jsonb
  language sql stable security invoker set search_path = public as $$
  with mese as (
    select date_trunc('month', coalesce(p_mese, oggi()))::date as inizio
  ),
  mie as (
    select s.*, (s.registrata_il at time zone 'Europe/Rome')::date as giorno
    from spese s where s.utente_id = auth.uid()
  )
  select jsonb_build_object(
    'mese', m.inizio,
    'risparmio', coalesce((select sum(risparmio) from mie
                           where giorno >= m.inizio and giorno < (m.inizio + interval '1 month')), 0),
    'totale', coalesce((select sum(totale) from mie
                        where giorno >= m.inizio and giorno < (m.inizio + interval '1 month')), 0),
    'spese', (select count(*) from mie where giorno >= m.inizio and giorno < (m.inizio + interval '1 month')),
    'risparmio_totale', coalesce((select sum(risparmio) from mie), 0)
  )
  from mese m;
$$;

-- ---------------------------------------------------------------------------
-- Sicurezza
-- ---------------------------------------------------------------------------

alter table public.spese enable row level security;
alter table public.righe_spesa enable row level security;

-- Lettura e cancellazione solo delle proprie spese. Nessuna policy di insert/update:
-- le spese si creano solo con registra_spesa (security definer), così le cifre sono del server.
create policy proprie on public.spese for select using (utente_id = auth.uid());
create policy proprie_delete on public.spese for delete using (utente_id = auth.uid());
create policy proprie on public.righe_spesa for select
  using (exists (select 1 from public.spese s where s.id = spesa_id and s.utente_id = auth.uid()));

grant select, delete on public.spese to authenticated;
grant select on public.righe_spesa to authenticated;

-- riepilogo_spesa resta interna: la chiama solo registra_spesa.
grant execute on function public.registra_spesa(bigint, jsonb, timestamptz, text) to authenticated;
grant execute on function public.riepilogo_risparmio(date) to authenticated;
-- Leggono solo offerte pubbliche: utili anche all'app e al pannello.
grant execute on function public.offerta_valida_in_negozio(public.offerte, public.negozi) to anon, authenticated;
grant execute on function public.prezzo_riferimento(bigint, date, bigint) to anon, authenticated;
