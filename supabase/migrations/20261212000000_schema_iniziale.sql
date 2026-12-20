-- SuperMarkettiamo – schema iniziale (vedi ARCHITETTURA.md §3 e docs/analisi-area-monte-di-procida-bacoli.md)
--
-- Requisiti fissi del prodotto, imposti qui dal database e non solo dall'app:
--   1. Le offerte NON contengono immagini: nessuna colonna per immagini/foto/loghi nelle tabelle
--      pubblicate. Le pagine del volantino restano nello Storage privato, solo per la pipeline.
--   2. Ogni offerta ha SEMPRE il link alla fonte del prezzo (offerte.url_fonte NOT NULL, https).
--   3. Ogni offerta si può segnalare ("segnala errore"): tabella segnalazioni + coda di verifica.
--   4. Il disclaimer legale è sempre restituito dall'API (testi_legali + pacchetto_zona).

-- Estensioni nello schema "extensions" (come raccomanda Supabase): in "public" PostGIS
-- esporrebbe la tabella spatial_ref_sys tramite l'API, senza RLS.
create schema if not exists extensions;
create extension if not exists postgis with schema extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

-- Le funzioni nuove non sono eseguibili da tutti per default: ogni permesso è dato
-- esplicitamente in fondo al file (sezione "Permessi sulle funzioni").
alter default privileges in schema public revoke execute on functions from public;

-- unaccent() non è IMMUTABLE e non si può usare in un indice: serve il classico wrapper.
create or replace function public.f_unaccent(t text) returns text
  language sql immutable parallel safe strict set search_path = ''
  return extensions.unaccent('extensions.unaccent'::regdictionary, t);

-- Amministratore = ruolo 'admin' in app_metadata del token Supabase.
create or replace function public.e_admin() returns boolean
  language sql stable set search_path = ''
  return coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);

-- ---------------------------------------------------------------------------
-- Anagrafica
-- ---------------------------------------------------------------------------

-- Insegna. Solo il nome in testo: niente loghi (marchi e diritti d'immagine).
create table public.catene (
  id text primary key check (id ~ '^[a-z0-9-]+$'),   -- 'conad', 'crai', 'md'...
  nome text not null,
  sito text check (sito is null or sito ~ '^https://'),
  pagina_volantini text check (pagina_volantini is null or pagina_volantini ~ '^https://'),
  attiva boolean not null default true
);

-- Molte catene fanno volantini diversi per zona o per singolo negozio (Conad, Crai).
create table public.zone_volantino (
  id bigint generated always as identity primary key,
  catena_id text not null references public.catene,
  nome text not null,
  unique (catena_id, nome)
);

create table public.negozi (
  id bigint generated always as identity primary key,
  catena_id text not null references public.catene,
  zona_volantino_id bigint references public.zone_volantino,
  nome text not null,
  indirizzo text,
  comune text not null,
  posizione extensions.geography(point, 4326) not null,
  fonte_anagrafica text not null default 'openstreetmap', -- 'openstreetmap' (ODbL) | 'sito_catena' | 'manuale'
  id_esterno text,                                        -- id OSM o del sito della catena
  attivo boolean not null default true,
  unique (catena_id, id_esterno)
);
create index on public.negozi using gist (posizione);

-- ---------------------------------------------------------------------------
-- Catalogo
-- ---------------------------------------------------------------------------

create table public.gruppi (           -- prodotti "equivalenti": pasta di semola, passata...
  id bigint generated always as identity primary key,
  nome text not null unique,
  unita text not null check (unita in ('kg', 'l', 'pz'))
);

create table public.prodotti (
  id bigint generated always as identity primary key,
  gruppo_id bigint not null references public.gruppi,
  marca text,
  nome text not null,
  quantita numeric not null check (quantita > 0),  -- nell'unità del gruppo: 0.5 (kg), 1 (l), 6 (pz)
  formato text not null,                           -- com'è scritto: '500 g', '6 x 1,5 l'
  ean text unique
);
create index on public.prodotti
  using gin (public.f_unaccent(lower(coalesce(marca, '') || ' ' || nome)) extensions.gin_trgm_ops);

-- "Come la catena X scrive questo prodotto" → prodotto. Cresce a ogni conferma umana.
create table public.alias_prodotto (
  catena_id text not null references public.catene,
  testo_normalizzato text not null,
  prodotto_id bigint not null references public.prodotti,
  confermato_da uuid,
  confermato_il timestamptz not null default now(),
  primary key (catena_id, testo_normalizzato)
);

-- ---------------------------------------------------------------------------
-- Staging (solo pipeline e amministratori: nessuna policy per anon/authenticated)
-- ---------------------------------------------------------------------------

create type public.stato_volantino as enum (
  'scoperto', 'scaricato', 'pagine_pronte', 'in_lettura', 'letto',
  'controllato', 'in_revisione', 'pubblicato', 'errore'
);

create table public.volantini (
  id bigint generated always as identity primary key,
  catena_id text not null references public.catene,
  zona_volantino_id bigint references public.zone_volantino,
  titolo text,
  url_fonte text not null check (url_fonte ~ '^https://'),  -- pagina ufficiale del volantino
  url_pdf text check (url_pdf is null or url_pdf ~ '^https://'),
  hash_pdf text unique,                -- stesso PDF = stesso volantino, non si rilegge
  valido_dal date,
  valido_al date,
  stato public.stato_volantino not null default 'scoperto',
  errore text,
  tentativi int not null default 0,
  scoperto_il timestamptz not null default now(),
  pubblicato_il timestamptz,
  check (valido_al is null or valido_dal is null or valido_al >= valido_dal)
);
create index on public.volantini (stato);

create table public.pagine (
  id bigint generated always as identity primary key,
  volantino_id bigint not null references public.volantini on delete cascade,
  numero int not null check (numero > 0),
  percorso_immagine text not null,     -- nello Storage PRIVATO, mai servito all'app
  hash_immagine text not null,
  testo_pdf text,
  stato text not null default 'da_leggere'
    check (stato in ('da_leggere', 'in_lettura', 'letta', 'errore')),
  unique (volantino_id, numero)
);
create index on public.pagine (hash_immagine);

create table public.righe_estratte (
  id bigint generated always as identity primary key,
  pagina_id bigint not null references public.pagine on delete cascade,
  dati jsonb not null,                 -- output grezzo del modello, per audit e rilettura
  nome_letto text,
  marca_letta text,
  formato_letto text,
  prezzo numeric,
  prezzo_prima numeric,
  prezzo_unitario_letto numeric,
  solo_con_carta boolean,
  valido_dal date,
  valido_al date,
  riquadro int[],                      -- x, y, larghezza, altezza sulla pagina (solo per la revisione)
  modello text not null,
  controlli jsonb not null default '{}',
  prodotto_id bigint references public.prodotti,
  abbinamento text check (abbinamento in ('alias', 'automatico', 'llm', 'manuale')),
  stato text not null default 'da_controllare'
    check (stato in ('da_controllare', 'da_rivedere', 'approvata', 'scartata'))
);
create index on public.righe_estratte (stato);

-- ---------------------------------------------------------------------------
-- Pubblicato: quello che legge l'app. Nessuna colonna immagine, di proposito.
-- ---------------------------------------------------------------------------

create table public.offerte (
  id bigint generated always as identity primary key,
  riga_id bigint references public.righe_estratte,   -- null solo per inserimenti manuali
  volantino_id bigint not null references public.volantini,
  catena_id text not null references public.catene,
  zona_volantino_id bigint references public.zone_volantino,
  prodotto_id bigint not null references public.prodotti,
  descrizione text not null,           -- testo mostrato: "Barilla Spaghetti n.5 500 g"
  prezzo numeric(10, 2) not null check (prezzo > 0),
  prezzo_prima numeric(10, 2) check (prezzo_prima is null or prezzo_prima > prezzo),
  solo_con_carta boolean not null default false,
  condizioni text,                     -- "max 3 pezzi", "dal 2° pezzo"...
  valida_dal date not null,
  valida_al date not null,
  -- Link alla fonte del prezzo: OBBLIGATORIO. Pagina ufficiale del volantino (con #pagina se c'è).
  url_fonte text not null check (url_fonte ~ '^https://[^\s]+$'),
  pagina_volantino int check (pagina_volantino is null or pagina_volantino > 0),
  -- Nascosta quando una segnalazione viene confermata, in attesa di correzione.
  nascosta boolean not null default false,
  pubblicata_il timestamptz not null default now(),
  aggiornata_il timestamptz not null default now(),
  check (valida_al >= valida_dal)
);
create index on public.offerte (zona_volantino_id, valida_al);
create index on public.offerte (catena_id, valida_al);
create index on public.offerte (prodotto_id, valida_al);

-- Registro delle modifiche alle offerte pubblicate (chi, quando, prima/dopo).
create table public.registro_offerte (
  id bigint generated always as identity primary key,
  offerta_id bigint not null,
  operazione text not null,
  autore uuid,
  ruolo_db text not null default current_user,
  prima jsonb,
  dopo jsonb,
  creato_il timestamptz not null default now()
);
create index on public.registro_offerte (offerta_id, creato_il);

create or replace function public.registra_offerta() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  insert into public.registro_offerte (offerta_id, operazione, autore, ruolo_db, prima, dopo)
  values (coalesce(new.id, old.id), tg_op, auth.uid(), session_user,
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return null;
end $$;
create trigger offerte_registro after update or delete on public.offerte
  for each row execute function public.registra_offerta();

-- Ogni pubblicazione o correzione alza la versione dei dati (cache dell'app).
create table public.pubblicazioni (
  id bigint generated always as identity primary key,
  volantino_id bigint references public.volantini,
  motivo text not null default 'pubblicazione',
  creata_il timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Testi legali (disclaimer sempre presente, versionato)
-- ---------------------------------------------------------------------------

create table public.testi_legali (
  id bigint generated always as identity primary key,
  chiave text not null,                -- 'disclaimer_prezzi'
  versione int not null,
  testo text not null,
  in_vigore_dal timestamptz not null default now(),
  unique (chiave, versione)
);

create or replace function public.disclaimer_corrente() returns jsonb
  language sql stable set search_path = ''
  return (
    select jsonb_build_object('versione', versione, 'testo', testo)
    from public.testi_legali
    where chiave = 'disclaimer_prezzi' and in_vigore_dal <= now()
    order by versione desc
    limit 1
  );

insert into public.testi_legali (chiave, versione, testo) values (
  'disclaimer_prezzi', 1,
  'I prezzi e le offerte mostrati sono letti automaticamente dai volantini pubblicati dai supermercati '
  || 'e possono contenere errori, essere incompleti o non più aggiornati. Fa fede esclusivamente il '
  || 'volantino ufficiale (raggiungibile dal link "Fonte" di ogni offerta) o il prezzo esposto in negozio. '
  || 'SuperMarkettiamo non è affiliato alle catene citate e non si assume alcuna responsabilità per '
  || 'informazioni errate, incomplete o non aggiornate, né per decisioni prese sulla base di esse. '
  || 'Se trovi un errore usa "Segnala errore": lo verificheremo.'
);

-- Accettazione del disclaimer da parte dell'utente (la "spunta" al primo avvio).
create table public.accettazioni_disclaimer (
  utente_id uuid not null default auth.uid(),
  versione int not null,
  accettato_il timestamptz not null default now(),
  primary key (utente_id, versione)
);

-- Data e versione non le decide il client: la data è sempre quella del server e la versione
-- deve esistere davvero (altrimenti l'accettazione non vale come prova).
create or replace function public.normalizza_accettazione() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  new.accettato_il := now();
  if not exists (select 1 from public.testi_legali
                 where chiave = 'disclaimer_prezzi' and versione = new.versione) then
    raise exception 'Versione del disclaimer inesistente: %', new.versione using errcode = '23503';
  end if;
  return new;
end $$;
create trigger accettazioni_normalizza before insert on public.accettazioni_disclaimer
  for each row execute function public.normalizza_accettazione();

-- ---------------------------------------------------------------------------
-- Segnalazioni ("Segnala errore")
-- ---------------------------------------------------------------------------

create table public.segnalazioni (
  id bigint generated always as identity primary key,
  offerta_id bigint not null references public.offerte on delete cascade,
  utente_id uuid not null default auth.uid(),
  motivo text not null
    check (motivo in ('prezzo', 'prodotto', 'date', 'carta_fedelta', 'non_trovato', 'link_fonte', 'altro')),
  nota text check (nota is null or length(nota) <= 500),
  prezzo_visto numeric(10, 2) check (prezzo_visto is null or prezzo_visto > 0),
  stato text not null default 'aperta'
    check (stato in ('aperta', 'in_verifica', 'confermata', 'respinta')),
  esito_nota text,
  creata_il timestamptz not null default now(),
  risolta_il timestamptz,
  risolta_da uuid
);
create index on public.segnalazioni (stato, creata_il);
create unique index segnalazioni_una_aperta_per_utente
  on public.segnalazioni (offerta_id, utente_id) where stato in ('aperta', 'in_verifica');

-- Ogni nuova segnalazione parte "pulita", anche se inserita direttamente nella tabella
-- (via API) invece che con segnala_errore: il client non può retrodatarla per aggirare il
-- limite, né precompilare i campi dell'esito. Poi il limite anti-abuso: max 20 al giorno.
create or replace function public.limita_segnalazioni() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  new.utente_id := coalesce(auth.uid(), new.utente_id);
  new.stato := 'aperta';
  new.creata_il := now();
  new.esito_nota := null;
  new.risolta_il := null;
  new.risolta_da := null;
  -- serializza gli inserimenti dello stesso utente, così il conteggio non ha corse
  perform pg_advisory_xact_lock(hashtextextended(new.utente_id::text, 0));
  if (select count(*) from public.segnalazioni
      where utente_id = new.utente_id and creata_il > now() - interval '1 day') >= 20 then
    raise exception 'Limite di segnalazioni giornaliere raggiunto' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger segnalazioni_limite before insert on public.segnalazioni
  for each row execute function public.limita_segnalazioni();

-- ---------------------------------------------------------------------------
-- Lista dell'utente (facoltativa nell'MVP: il confronto gira sul telefono)
-- ---------------------------------------------------------------------------

create table public.voci_lista (
  id bigint generated always as identity primary key,
  utente_id uuid not null default auth.uid(),
  prodotto_id bigint references public.prodotti,
  gruppo_id bigint references public.gruppi,
  confezioni int not null default 1 check (confezioni between 1 and 20),
  check ((prodotto_id is null) <> (gruppo_id is null))
);

-- Tetto per utente: chiunque può creare un utente anonimo, quindi la tabella non deve poter
-- crescere senza limiti.
create or replace function public.limita_voci_lista() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('voci_lista:' || new.utente_id::text, 0));
  if (select count(*) from public.voci_lista where utente_id = new.utente_id) >= 500 then
    raise exception 'Lista piena (max 500 voci)' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger voci_lista_limite before insert on public.voci_lista
  for each row execute function public.limita_voci_lista();

-- ---------------------------------------------------------------------------
-- RPC per l'app
-- ---------------------------------------------------------------------------

create or replace function public.versione_dati() returns bigint
  language sql stable set search_path = ''
  return coalesce((select max(id) from public.pubblicazioni), 0);

-- Tutto quello che serve all'app per una zona, in una chiamata. Ogni offerta include
-- url_fonte; la risposta include sempre il disclaimer. Nessun campo immagine.
create or replace function public.pacchetto_zona(
  lat double precision, lng double precision, raggio_km int default 10
) returns jsonb
  language sql stable set search_path = public, extensions as $$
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
      and exists (
        select 1 from vicini v
        where v.catena_id = o.catena_id
          and (o.zona_volantino_id is null or v.zona_volantino_id = o.zona_volantino_id)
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
        'zona_volantino_id', o.zona_volantino_id, 'descrizione', o.descrizione,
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

-- "Segnala errore": crea la segnalazione dell'utente corrente.
create or replace function public.segnala_errore(
  p_offerta_id bigint, p_motivo text, p_nota text default null, p_prezzo_visto numeric default null
) returns jsonb
  language plpgsql security invoker set search_path = public as $$
declare
  v_id bigint;
begin
  if auth.uid() is null then
    raise exception 'Serve un accesso (anche anonimo) per segnalare un errore' using errcode = '28000';
  end if;
  insert into segnalazioni (offerta_id, motivo, nota, prezzo_visto)
  values (p_offerta_id, p_motivo, nullif(trim(p_nota), ''), p_prezzo_visto)
  returning id into v_id;
  return jsonb_build_object(
    'id', v_id, 'stato', 'aperta',
    'messaggio', 'Grazie! Verificheremo la segnalazione confrontandola con il volantino ufficiale.'
  );
end $$;

-- Esito della verifica (solo amministratori). Se confermata, l'offerta viene nascosta finché
-- non viene corretta; la versione dei dati sale così le app aggiornano la cache.
create or replace function public.risolvi_segnalazione(
  p_segnalazione_id bigint, p_esito text, p_nota text default null
) returns void
  language plpgsql security definer set search_path = public as $$
declare
  v_offerta bigint;
begin
  if not e_admin() then
    raise exception 'Solo gli amministratori possono risolvere le segnalazioni' using errcode = '42501';
  end if;
  if p_esito not in ('in_verifica', 'confermata', 'respinta') then
    raise exception 'Esito non valido: %', p_esito using errcode = '22023';
  end if;
  update segnalazioni
     set stato = p_esito, esito_nota = p_nota,
         risolta_il = case when p_esito = 'in_verifica' then null else now() end,
         risolta_da = case when p_esito = 'in_verifica' then null else auth.uid() end
   where id = p_segnalazione_id
  returning offerta_id into v_offerta;
  if v_offerta is null then
    raise exception 'Segnalazione % non trovata', p_segnalazione_id using errcode = 'P0002';
  end if;
  if p_esito = 'confermata' then
    update offerte set nascosta = true, aggiornata_il = now() where id = v_offerta;
    insert into pubblicazioni (motivo) values ('segnalazione confermata #' || p_segnalazione_id);
  end if;
end $$;

-- Coda di verifica per il pannello (solo amministratori, via RLS sulle tabelle sottostanti).
create or replace view public.coda_segnalazioni with (security_invoker = true) as
  select s.id, s.creata_il, s.stato, s.motivo, s.nota, s.prezzo_visto,
         o.id as offerta_id, o.catena_id, o.descrizione, o.prezzo, o.url_fonte, o.pagina_volantino,
         (select count(*) from segnalazioni s2
           where s2.offerta_id = o.id and s2.stato in ('aperta', 'in_verifica')) as segnalazioni_aperte
  from segnalazioni s join offerte o on o.id = s.offerta_id
  where s.stato in ('aperta', 'in_verifica');

-- ---------------------------------------------------------------------------
-- Sicurezza (RLS)
-- ---------------------------------------------------------------------------

alter table public.catene enable row level security;
alter table public.zone_volantino enable row level security;
alter table public.negozi enable row level security;
alter table public.gruppi enable row level security;
alter table public.prodotti enable row level security;
alter table public.alias_prodotto enable row level security;
alter table public.volantini enable row level security;
alter table public.pagine enable row level security;
alter table public.righe_estratte enable row level security;
alter table public.offerte enable row level security;
alter table public.pubblicazioni enable row level security;
alter table public.testi_legali enable row level security;
alter table public.accettazioni_disclaimer enable row level security;
alter table public.segnalazioni enable row level security;
alter table public.voci_lista enable row level security;
alter table public.registro_offerte enable row level security;

-- Lettura pubblica dell'anagrafica e del catalogo
create policy lettura_pubblica on public.catene for select using (true);
create policy lettura_pubblica on public.zone_volantino for select using (true);
create policy lettura_pubblica on public.negozi for select using (true);
create policy lettura_pubblica on public.gruppi for select using (true);
create policy lettura_pubblica on public.prodotti for select using (true);
create policy lettura_pubblica on public.pubblicazioni for select using (true);
create policy lettura_pubblica on public.testi_legali for select using (true);
-- Offerte: il pubblico vede solo quelle non nascoste; gli admin tutte.
create policy lettura_pubblica on public.offerte for select using (not nascosta or public.e_admin());

-- Staging: nessun accesso pubblico; gli admin leggono e correggono dal pannello.
create policy admin_tutto on public.volantini for all using (public.e_admin()) with check (public.e_admin());
create policy admin_tutto on public.pagine for all using (public.e_admin()) with check (public.e_admin());
create policy admin_tutto on public.righe_estratte for all using (public.e_admin()) with check (public.e_admin());
create policy admin_tutto on public.alias_prodotto for all using (public.e_admin()) with check (public.e_admin());
create policy admin_scrittura on public.offerte for update using (public.e_admin()) with check (public.e_admin());

create policy admin_lettura on public.registro_offerte for select using (public.e_admin());

-- Disclaimer: ognuno registra e vede solo le proprie accettazioni.
create policy proprie on public.accettazioni_disclaimer for select using (utente_id = auth.uid());
create policy proprie_insert on public.accettazioni_disclaimer for insert with check (utente_id = auth.uid());

-- Segnalazioni: l'utente crea e vede le proprie; l'admin vede tutte (la risoluzione passa dalla RPC).
create policy proprie on public.segnalazioni for select using (utente_id = auth.uid() or public.e_admin());
create policy proprie_insert on public.segnalazioni for insert
  with check (utente_id = auth.uid() and stato = 'aperta');

-- Lista: solo la propria.
create policy proprie on public.voci_lista for all using (utente_id = auth.uid()) with check (utente_id = auth.uid());

-- Permessi sulle funzioni: prima si toglie tutto (anche i grant automatici di Supabase verso
-- anon e authenticated), poi si dà solo quello che serve. Le funzioni dei trigger non
-- hanno bisogno di permessi per chi inserisce.
revoke execute on all functions in schema public from public, anon, authenticated;
-- e_admin e f_unaccent sono usate dentro le policy e negli indici: devono essere eseguibili.
grant execute on function public.e_admin() to anon, authenticated;
grant execute on function public.f_unaccent(text) to anon, authenticated;
grant execute on function public.risolvi_segnalazione(bigint, text, text) to authenticated;
grant execute on function public.pacchetto_zona(double precision, double precision, int) to anon, authenticated;
grant execute on function public.segnala_errore(bigint, text, text, numeric) to authenticated;
grant execute on function public.versione_dati() to anon, authenticated;
grant execute on function public.disclaimer_corrente() to anon, authenticated;
