-- SuperMarkettiamo – estensione per estrazione multi-modello, verifica incrociata,
-- API partner per i supermercati e code di revisione del pannello admin.

-- ---------------------------------------------------------------------------
-- 1. Estensione staging righe_estratte (multi-modello + verifica incrociata)
-- ---------------------------------------------------------------------------

alter table public.righe_estratte
  add column if not exists provider text,
  add column if not exists confidenza numeric(4, 3)
    check (confidenza is null or (confidenza >= 0 and confidenza <= 1)),
  add column if not exists verifica_secondaria jsonb,
  add column if not exists note_revisione text,
  add column if not exists revisionata_da uuid,
  add column if not exists revisionata_il timestamptz;

-- ---------------------------------------------------------------------------
-- 2. Partner Supermercati: onboarding, verifica identità, chiavi API, invii
-- ---------------------------------------------------------------------------

create table public.partner_supermercati (
  id bigint generated always as identity primary key,
  ragione_sociale text not null,
  partita_iva text not null unique check (partita_iva ~ '^[0-9]{11}$'),
  email_aziendale text not null check (email_aziendale ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  pec text check (pec is null or pec ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  sito_web text check (sito_web is null or sito_web ~ '^https://[^\s]+$'),
  telefono text,
  catena_id text references public.catene,
  stato text not null default 'in_attesa'
    check (stato in ('in_attesa', 'in_verifica', 'verificato', 'sospeso', 'rifiutato')),
  livello_fiducia text not null default 'revisione_obbligatoria'
    check (livello_fiducia in ('revisione_obbligatoria', 'pubblicazione_diretta')),
  metodo_verifica text
    check (metodo_verifica is null or metodo_verifica in (
      'visura_camerale', 'pec', 'dominio_dns', 'chiamata_negozio', 'contratto_firmato'
    )),
  codice_verifica text not null,
  note_verifica text,
  verificato_da uuid,
  verificato_il timestamptz,
  creato_il timestamptz not null default now()
);
create index on public.partner_supermercati (stato);

create table public.partner_negozi (
  partner_id bigint not null references public.partner_supermercati on delete cascade,
  negozio_id bigint not null references public.negozi on delete cascade,
  approvato boolean not null default false,
  approvato_da uuid,
  approvato_il timestamptz,
  primary key (partner_id, negozio_id)
);

-- Le chiavi API sono salvate SOLO come hash SHA-256 esadecimale (mai in chiaro).
create table public.chiavi_api_partner (
  id bigint generated always as identity primary key,
  partner_id bigint not null references public.partner_supermercati on delete cascade,
  nome text not null,
  prefisso text not null,
  hash_chiave text not null unique check (hash_chiave ~ '^[0-9a-f]{64}$'),
  attiva boolean not null default true,
  scade_il timestamptz,
  ultimo_uso_il timestamptz,
  creata_da uuid,
  creata_il timestamptz not null default now(),
  revocata_da uuid,
  revocata_il timestamptz
);
create index on public.chiavi_api_partner (partner_id, attiva);

create table public.invii_partner (
  id bigint generated always as identity primary key,
  partner_id bigint not null references public.partner_supermercati on delete cascade,
  chiave_api_id bigint references public.chiavi_api_partner,
  negozio_id bigint not null references public.negozi,
  prodotto_id bigint references public.prodotti,
  descrizione text not null,
  marca text,
  formato text,
  ean text,
  prezzo numeric(10, 2) not null check (prezzo > 0),
  prezzo_prima numeric(10, 2) check (prezzo_prima is null or prezzo_prima > prezzo),
  solo_con_carta boolean not null default false,
  condizioni text,
  valida_dal date not null,
  valida_al date not null,
  url_fonte text not null check (url_fonte ~ '^https://[^\s]+$'),
  controlli jsonb not null default '{}',
  stato text not null default 'in_attesa'
    check (stato in ('in_attesa', 'approvata', 'pubblicata', 'rifiutata')),
  motivo_rifiuto text,
  offerta_id bigint,
  creato_il timestamptz not null default now(),
  revisionato_da uuid,
  revisionato_il timestamptz,
  check (valida_al >= valida_dal)
);
create index on public.invii_partner (stato, creato_il);
create index on public.invii_partner (partner_id, creato_il desc);

-- ---------------------------------------------------------------------------
-- 3. Estensione public.offerte (mantenendo invariato il divieto immagini)
-- ---------------------------------------------------------------------------

alter table public.offerte
  alter column volantino_id drop not null,
  add column if not exists origine text not null default 'volantino'
    check (origine in ('volantino', 'partner_api', 'manuale')),
  add column if not exists partner_id bigint references public.partner_supermercati,
  add column if not exists negozio_id bigint references public.negozi;

alter table public.offerte
  drop constraint if exists offerte_origine_coerente,
  add constraint offerte_origine_coerente check (
    (origine = 'volantino' and volantino_id is not null)
    or (origine = 'partner_api' and partner_id is not null)
    or origine = 'manuale'
  );

create index if not exists offerte_negozio_valida_idx
  on public.offerte (negozio_id, valida_al)
  where negozio_id is not null;

alter table public.invii_partner
  drop constraint if exists invii_partner_offerta_fk,
  add constraint invii_partner_offerta_fk
    foreign key (offerta_id) references public.offerte(id) on delete set null;

-- ---------------------------------------------------------------------------
-- 4. RPC per Onboarding, Verifica Partner, Chiavi API e Revisione Admin
-- ---------------------------------------------------------------------------

-- Un supermercato richiede l'accesso alle API partner indicando i propri punti vendita.
-- Resta in stato 'in_attesa' finché un amministratore non ne verifica l'identità.
create or replace function public.richiedi_accesso_partner(
  p_ragione_sociale text,
  p_partita_iva text,
  p_email_aziendale text,
  p_negozi_ids bigint[],
  p_pec text default null,
  p_sito_web text default null,
  p_telefono text default null,
  p_catena_id text default null
) returns jsonb
  language plpgsql security definer set search_path = public as $$
declare
  v_partner_id bigint;
  -- gen_random_uuid è casuale in senso crittografico: il codice non si può indovinare.
  v_codice text := 'SMK-VERIFY-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
  v_mancante bigint;
begin
  if coalesce(cardinality(p_negozi_ids), 0) not between 1 and 500 then
    raise exception 'Indicare da 1 a 500 negozi da associare' using errcode = '22023';
  end if;
  select x into v_mancante from unnest(p_negozi_ids) x
   where not exists (select 1 from public.negozi n where n.id = x) limit 1;
  if found then
    raise exception 'Negozio % non trovato', v_mancante using errcode = 'P0002';
  end if;

  insert into public.partner_supermercati (
    ragione_sociale, partita_iva, email_aziendale, pec, sito_web, telefono, catena_id, codice_verifica
  ) values (
    trim(p_ragione_sociale), trim(p_partita_iva), lower(trim(p_email_aziendale)),
    nullif(lower(trim(p_pec)), ''), nullif(trim(p_sito_web), ''), nullif(trim(p_telefono), ''),
    nullif(trim(p_catena_id), ''), v_codice
  ) returning id into v_partner_id;

  insert into public.partner_negozi (partner_id, negozio_id)
  select distinct v_partner_id, x from unnest(p_negozi_ids) x;

  return jsonb_build_object(
    'partner_id', v_partner_id,
    'stato', 'in_attesa',
    'codice_verifica', v_codice,
    'messaggio', 'Richiesta registrata. Il team SuperMarkettiamo verificherà P.IVA, PEC/dominio e titolarità dei punti vendita.'
  );
end $$;

create or replace function public.verifica_partner(
  p_partner_id bigint,
  p_stato text,
  p_livello_fiducia text default 'revisione_obbligatoria',
  p_metodo_verifica text default null,
  p_note text default null,
  p_approva_negozi boolean default true
) returns void
  language plpgsql security definer set search_path = public as $$
begin
  if not public.e_admin() then
    raise exception 'Solo gli amministratori possono verificare i partner' using errcode = '42501';
  end if;
  if p_stato not in ('in_attesa', 'in_verifica', 'verificato', 'sospeso', 'rifiutato') then
    raise exception 'Stato partner non valido: %', p_stato using errcode = '22023';
  end if;
  if p_livello_fiducia not in ('revisione_obbligatoria', 'pubblicazione_diretta') then
    raise exception 'Livello fiducia non valido: %', p_livello_fiducia using errcode = '22023';
  end if;

  update public.partner_supermercati
     set stato = p_stato,
         livello_fiducia = p_livello_fiducia,
         metodo_verifica = coalesce(p_metodo_verifica, metodo_verifica),
         note_verifica = coalesce(p_note, note_verifica),
         verificato_da = case when p_stato = 'verificato' then auth.uid() else verificato_da end,
         verificato_il = case when p_stato = 'verificato' then now() else verificato_il end
   where id = p_partner_id;

  if not found then
    raise exception 'Partner % non trovato', p_partner_id using errcode = 'P0002';
  end if;

  if p_stato = 'verificato' and p_approva_negozi then
    update public.partner_negozi
       set approvato = true, approvato_da = auth.uid(), approvato_il = now()
     where partner_id = p_partner_id and not approvato;
  elsif p_stato in ('sospeso', 'rifiutato') then
    update public.chiavi_api_partner
       set attiva = false, revocata_da = auth.uid(), revocata_il = now()
     where partner_id = p_partner_id and attiva;
  end if;
end $$;

create or replace function public.registra_chiave_api_partner(
  p_partner_id bigint,
  p_nome text,
  p_prefisso text,
  p_hash_chiave text,
  p_scade_il timestamptz default null
) returns bigint
  language plpgsql security definer set search_path = public as $$
declare
  v_stato text;
  v_id bigint;
begin
  if not public.e_admin() then
    raise exception 'Solo gli amministratori possono emettere chiavi API' using errcode = '42501';
  end if;
  select stato into v_stato from public.partner_supermercati where id = p_partner_id;
  if v_stato is null then
    raise exception 'Partner % non trovato', p_partner_id using errcode = 'P0002';
  end if;
  if v_stato <> 'verificato' then
    raise exception 'Il partner % non è verificato (stato: %)', p_partner_id, v_stato using errcode = '42501';
  end if;

  insert into public.chiavi_api_partner (partner_id, nome, prefisso, hash_chiave, scade_il, creata_da)
  values (p_partner_id, trim(p_nome), trim(p_prefisso), lower(trim(p_hash_chiave)), p_scade_il, auth.uid())
  returning id into v_id;

  return v_id;
end $$;

create or replace function public.revoca_chiave_api_partner(p_chiave_id bigint) returns void
  language plpgsql security definer set search_path = public as $$
begin
  if not public.e_admin() then
    raise exception 'Solo gli amministratori possono revocare le chiavi API' using errcode = '42501';
  end if;
  update public.chiavi_api_partner
     set attiva = false, revocata_da = auth.uid(), revocata_il = now()
   where id = p_chiave_id;
  if not found then
    raise exception 'Chiave % non trovata', p_chiave_id using errcode = 'P0002';
  end if;
end $$;

-- Chiamata esclusivamente dalla Edge Function (con service_role) per autenticare un Bearer token.
create or replace function public.autentica_chiave_partner(p_hash_chiave text) returns jsonb
  language plpgsql security definer set search_path = public as $$
declare
  v_chiave record;
  v_negozi bigint[];
begin
  select c.id as chiave_api_id, c.partner_id, c.attiva, c.scade_il,
         p.ragione_sociale, p.catena_id, p.stato as stato_partner, p.livello_fiducia
    into v_chiave
    from public.chiavi_api_partner c
    join public.partner_supermercati p on p.id = c.partner_id
   where c.hash_chiave = lower(trim(p_hash_chiave));

  if v_chiave is null then
    return null;
  end if;
  if not v_chiave.attiva or (v_chiave.scade_il is not null and v_chiave.scade_il <= now()) then
    return null;
  end if;
  if v_chiave.stato_partner <> 'verificato' then
    return null;
  end if;

  select coalesce(array_agg(negozio_id order by negozio_id), '{}')
    into v_negozi
    from public.partner_negozi
   where partner_id = v_chiave.partner_id and approvato;

  update public.chiavi_api_partner set ultimo_uso_il = now() where id = v_chiave.chiave_api_id;

  return jsonb_build_object(
    'partner_id', v_chiave.partner_id,
    'chiave_api_id', v_chiave.chiave_api_id,
    'ragione_sociale', v_chiave.ragione_sociale,
    'catena_id', v_chiave.catena_id,
    'livello_fiducia', v_chiave.livello_fiducia,
    'negozi_autorizzati', to_jsonb(v_negozi)
  );
end $$;

-- Approva e pubblica una riga estratta dal volantino (con salvataggio opzionale dell'alias).
create or replace function public.approva_riga_estratta(
  p_riga_id bigint,
  p_prodotto_id bigint,
  p_descrizione text,
  p_prezzo numeric,
  p_prezzo_prima numeric default null,
  p_solo_con_carta boolean default false,
  p_condizioni text default null,
  p_valida_dal date default null,
  p_valida_al date default null,
  p_salva_alias boolean default true
) returns bigint
  language plpgsql security definer set search_path = public as $$
declare
  v_rec record;
  v_dal date;
  v_al date;
  v_offerta_id bigint;
  v_norm text;
  v_link_fonte text;
begin
  if not public.e_admin() then
    raise exception 'Solo gli amministratori possono approvare le righe' using errcode = '42501';
  end if;

  select r.*, pag.numero as numero_pagina, v.id as v_id, v.catena_id, v.zona_volantino_id,
         v.url_fonte as v_url_fonte, v.url_pdf as v_url_pdf, v.valido_dal as v_dal, v.valido_al as v_al
    into v_rec
    from public.righe_estratte r
    join public.pagine pag on pag.id = r.pagina_id
    join public.volantini v on v.id = pag.volantino_id
   where r.id = p_riga_id
     for update of r;

  if not found then
    raise exception 'Riga estratta % non trovata', p_riga_id using errcode = 'P0002';
  end if;
  -- Due clic (o due amministratori) sulla stessa riga non devono pubblicare due offerte.
  if v_rec.stato not in ('da_controllare', 'da_rivedere') then
    raise exception 'La riga % è già stata revisionata (%)', p_riga_id, v_rec.stato using errcode = '55000';
  end if;

  v_dal := coalesce(p_valida_dal, v_rec.valido_dal, v_rec.v_dal, public.oggi());
  v_al := coalesce(p_valida_al, v_rec.valido_al, v_rec.v_al, v_dal + 6);

  update public.righe_estratte
     set prodotto_id = p_prodotto_id,
         abbinamento = coalesce(abbinamento, 'manuale'),
         stato = 'approvata',
         revisionata_da = auth.uid(),
         revisionata_il = now()
   where id = p_riga_id;

  if p_salva_alias and nullif(trim(coalesce(v_rec.nome_letto, '')), '') is not null then
    v_norm := trim(regexp_replace(
      public.f_unaccent(lower(
        coalesce(v_rec.marca_letta || ' ', '')
        || v_rec.nome_letto
        || coalesce(' ' || v_rec.formato_letto, '')
      )),
      '\s+', ' ', 'g'
    ));
    insert into public.alias_prodotto (catena_id, testo_normalizzato, prodotto_id, confermato_da)
    values (v_rec.catena_id, v_norm, p_prodotto_id, auth.uid())
    on conflict (catena_id, testo_normalizzato) do update
      set prodotto_id = excluded.prodotto_id,
          confermato_da = excluded.confermato_da,
          confermato_il = now();
  end if;

  v_link_fonte := case
    when v_rec.v_url_pdf is not null then
      regexp_replace(v_rec.v_url_pdf, '#.*$', '') || '#page=' || v_rec.numero_pagina
    when v_rec.v_url_fonte ~* '\.pdf($|\?)' then
      regexp_replace(v_rec.v_url_fonte, '#.*$', '') || '#page=' || v_rec.numero_pagina
    else
      v_rec.v_url_fonte
  end;

  insert into public.offerte (
    riga_id, volantino_id, catena_id, zona_volantino_id, prodotto_id,
    descrizione, prezzo, prezzo_prima, solo_con_carta, condizioni,
    valida_dal, valida_al, url_fonte, pagina_volantino, origine
  ) values (
    p_riga_id, v_rec.v_id, v_rec.catena_id, v_rec.zona_volantino_id, p_prodotto_id,
    trim(p_descrizione), p_prezzo, p_prezzo_prima, coalesce(p_solo_con_carta, false),
    nullif(trim(p_condizioni), ''), v_dal, v_al,
    v_link_fonte,
    v_rec.numero_pagina, 'volantino'
  ) returning id into v_offerta_id;

  insert into public.pubblicazioni (volantino_id, motivo)
  values (v_rec.v_id, 'approvazione riga #' || p_riga_id);

  return v_offerta_id;
end $$;

create or replace function public.scarta_riga_estratta(
  p_riga_id bigint, p_nota text default null
) returns void
  language plpgsql security definer set search_path = public as $$
begin
  if not public.e_admin() then
    raise exception 'Solo gli amministratori possono scartare le righe' using errcode = '42501';
  end if;
  update public.righe_estratte
     set stato = 'scartata',
         note_revisione = nullif(trim(p_nota), ''),
         revisionata_da = auth.uid(),
         revisionata_il = now()
   where id = p_riga_id and stato in ('da_controllare', 'da_rivedere');
  if not found then
    raise exception 'Riga estratta % non trovata o già revisionata', p_riga_id using errcode = 'P0002';
  end if;
end $$;

-- Unico punto in cui un invio del partner diventa un'offerta: lo usano sia l'approvazione
-- dell'amministratore sia la pubblicazione diretta. Uso interno: chi chiama ha già i controlli.
create or replace function public.pubblica_invio_partner(p_invio_id bigint, p_prodotto_id bigint)
returns bigint
  language plpgsql set search_path = public as $$
declare
  v_offerta_id bigint;
begin
  insert into offerte (
    catena_id, zona_volantino_id, prodotto_id, descrizione, prezzo, prezzo_prima, solo_con_carta,
    condizioni, valida_dal, valida_al, url_fonte, origine, partner_id, negozio_id
  )
  select n.catena_id, n.zona_volantino_id, p_prodotto_id, i.descrizione, i.prezzo, i.prezzo_prima,
         i.solo_con_carta, i.condizioni, i.valida_dal, i.valida_al, i.url_fonte,
         'partner_api', i.partner_id, i.negozio_id
    from invii_partner i join negozi n on n.id = i.negozio_id
   where i.id = p_invio_id
  returning id into strict v_offerta_id;

  update invii_partner
     set stato = 'pubblicata', prodotto_id = p_prodotto_id, offerta_id = v_offerta_id,
         revisionato_da = auth.uid(), revisionato_il = now()
   where id = p_invio_id;
  return v_offerta_id;
end $$;

create or replace function public.approva_invio_partner(
  p_invio_id bigint, p_prodotto_id bigint default null
) returns bigint
  language plpgsql security definer set search_path = public as $$
declare
  v_invio invii_partner;
  v_prodotto_id bigint;
  v_offerta_id bigint;
begin
  if not e_admin() then
    raise exception 'Solo gli amministratori possono approvare invii partner' using errcode = '42501';
  end if;

  select * into v_invio from invii_partner where id = p_invio_id for update;
  if not found then
    raise exception 'Invio partner % non trovato', p_invio_id using errcode = 'P0002';
  end if;
  if v_invio.stato not in ('in_attesa', 'approvata') then
    raise exception 'L''invio % è già stato revisionato (%)', p_invio_id, v_invio.stato using errcode = '55000';
  end if;
  v_prodotto_id := coalesce(p_prodotto_id, v_invio.prodotto_id);
  if v_prodotto_id is null then
    raise exception 'Serve associare un prodotto del catalogo (prodotto_id) prima di pubblicare' using errcode = '22023';
  end if;

  v_offerta_id := pubblica_invio_partner(p_invio_id, v_prodotto_id);
  insert into pubblicazioni (motivo) values ('invio partner #' || p_invio_id);
  return v_offerta_id;
end $$;

create or replace function public.rifiuta_invio_partner(
  p_invio_id bigint, p_motivo text
) returns void
  language plpgsql security definer set search_path = public as $$
begin
  if not e_admin() then
    raise exception 'Solo gli amministratori possono rifiutare invii partner' using errcode = '42501';
  end if;
  update invii_partner
     set stato = 'rifiutata',
         motivo_rifiuto = nullif(trim(p_motivo), ''),
         revisionato_da = auth.uid(),
         revisionato_il = now()
   where id = p_invio_id and stato in ('in_attesa', 'approvata');
  if not found then
    raise exception 'Invio partner % non trovato o già revisionato', p_invio_id using errcode = 'P0002';
  end if;
end $$;

-- Salva (e, se il partner è abilitato, pubblica) un intero invio in UNA transazione: o va a buon
-- fine tutto, o non resta niente. Riservata alla Edge Function, che ha già validato i campi.
--   p_offerte: [{"riga": 1, "negozio_id": 5, "descrizione": ..., "controlli": {...}}, ...]
-- Restituisce un esito per riga, nello stesso ordine. Rimandare un'offerta identica (es. ritentativo
-- dopo un errore di rete) restituisce l'invio già registrato, con "gia_ricevuta": true.
create or replace function public.registra_invii_partner(
  p_partner_id bigint, p_chiave_api_id bigint, p_offerte jsonb
) returns jsonb
  language plpgsql security definer set search_path = public as $$
declare
  v_diretta boolean;
  v_riga jsonb;
  v_o invii_partner;
  v_vecchio invii_partner;
  v_motivo text;
  v_offerta_id bigint;
  v_pubblicate int := 0;
  v_esiti jsonb := '[]';
begin
  -- Gli invii dello stesso partner si mettono in fila: due copie simultanee non creano doppioni.
  perform pg_advisory_xact_lock(hashtextextended('invii_partner:' || p_partner_id, 0));

  select p.livello_fiducia = 'pubblicazione_diretta' into v_diretta
    from partner_supermercati p
    join chiavi_api_partner c on c.partner_id = p.id
   where p.id = p_partner_id and p.stato = 'verificato'
     and c.id = p_chiave_api_id and c.attiva and (c.scade_il is null or c.scade_il > now());
  if not found then
    raise exception 'Partner o chiave API non più validi' using errcode = '42501';
  end if;

  for v_riga in select * from jsonb_array_elements(p_offerte) loop
    v_o := jsonb_populate_record(null::invii_partner, v_riga);

    if not exists (select 1 from partner_negozi pn
                   where pn.partner_id = p_partner_id and pn.negozio_id = v_o.negozio_id and pn.approvato) then
      v_esiti := v_esiti || jsonb_build_object('riga', v_riga -> 'riga', 'stato', 'scartata',
        'codice', 'FORBIDDEN_STORE', 'errore', format('Negozio %s non autorizzato.', v_o.negozio_id));
      continue;
    end if;
    if v_o.prodotto_id is not null and not exists (select 1 from prodotti where id = v_o.prodotto_id) then
      v_esiti := v_esiti || jsonb_build_object('riga', v_riga -> 'riga', 'stato', 'scartata',
        'codice', 'PRODUCT_NOT_FOUND', 'errore', format('prodotto_id %s non trovato nel catalogo.', v_o.prodotto_id));
      continue;
    end if;

    v_motivo := case
      when not v_diretta then 'livello_fiducia_revisione_obbligatoria'
      when v_o.prodotto_id is null then 'prodotto_id_mancante'
      when exists (select 1 from jsonb_each(v_o.controlli) where value = 'false') then 'controlli_falliti'
    end;

    select i.* into v_vecchio from invii_partner i
     where i.partner_id = p_partner_id
       and (i.stato in ('in_attesa', 'approvata') or (i.stato = 'pubblicata' and i.offerta_id is not null))
       and i.negozio_id = v_o.negozio_id
       and i.valida_dal = v_o.valida_dal and i.valida_al = v_o.valida_al
       and i.prezzo = v_o.prezzo and i.descrizione = v_o.descrizione and i.url_fonte = v_o.url_fonte
       and i.solo_con_carta = v_o.solo_con_carta
       and (i.prezzo_prima, i.marca, i.formato, i.ean, i.condizioni)
           is not distinct from (v_o.prezzo_prima, v_o.marca, v_o.formato, v_o.ean, v_o.condizioni)
       -- l'amministratore può aver associato il prodotto dopo l'invio
       and (v_o.prodotto_id is null or i.prodotto_id is not distinct from v_o.prodotto_id)
     order by i.id desc limit 1;
    if found then
      v_esiti := v_esiti || (jsonb_strip_nulls(jsonb_build_object(
        'riga', v_riga -> 'riga', 'stato', v_vecchio.stato, 'invio_id', v_vecchio.id,
        'offerta_id', v_vecchio.offerta_id, 'gia_ricevuta', true)));
      continue;
    end if;

    insert into invii_partner (
      partner_id, chiave_api_id, negozio_id, prodotto_id, descrizione, marca, formato, ean, prezzo,
      prezzo_prima, solo_con_carta, condizioni, valida_dal, valida_al, url_fonte, controlli
    ) values (
      p_partner_id, p_chiave_api_id, v_o.negozio_id, v_o.prodotto_id, v_o.descrizione, v_o.marca,
      v_o.formato, v_o.ean, v_o.prezzo, v_o.prezzo_prima, v_o.solo_con_carta, v_o.condizioni,
      v_o.valida_dal, v_o.valida_al, v_o.url_fonte, v_o.controlli
    ) returning * into v_o;

    if v_motivo is null then
      v_offerta_id := pubblica_invio_partner(v_o.id, v_o.prodotto_id);
      v_pubblicate := v_pubblicate + 1;
      v_esiti := v_esiti || jsonb_build_object('riga', v_riga -> 'riga', 'stato', 'pubblicata',
        'invio_id', v_o.id, 'offerta_id', v_offerta_id);
    else
      v_esiti := v_esiti || jsonb_build_object('riga', v_riga -> 'riga', 'stato', 'in_attesa',
        'invio_id', v_o.id, 'motivo_revisione', v_motivo);
    end if;
  end loop;

  if v_pubblicate > 0 then
    insert into pubblicazioni (motivo)
    values (format('partner_api #%s (%s offerte)', p_partner_id, v_pubblicate));
  end if;
  return v_esiti;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Viste di coda per il pannello admin
-- ---------------------------------------------------------------------------

create or replace view public.coda_revisione_righe with (security_invoker = true) as
  select r.id, r.pagina_id, r.nome_letto, r.marca_letta, r.formato_letto,
         r.prezzo, r.prezzo_prima, r.prezzo_unitario_letto, r.solo_con_carta,
         r.valido_dal, r.valido_al, r.riquadro, r.modello, r.provider,
         r.confidenza, r.controlli, r.verifica_secondaria, r.prodotto_id,
         r.abbinamento, r.stato,
         pag.numero as pagina_numero, pag.percorso_immagine,
         v.id as volantino_id, v.catena_id, v.titolo as volantino_titolo,
         v.url_fonte, v.url_pdf, v.valido_dal as volantino_dal, v.valido_al as volantino_al
    from public.righe_estratte r
    join public.pagine pag on pag.id = r.pagina_id
    join public.volantini v on v.id = pag.volantino_id
   where r.stato in ('da_controllare', 'da_rivedere');

create or replace view public.coda_invii_partner with (security_invoker = true) as
  select i.id, i.partner_id, i.negozio_id, i.prodotto_id, i.descrizione,
         i.marca, i.formato, i.ean, i.prezzo, i.prezzo_prima,
         i.solo_con_carta, i.condizioni, i.valida_dal, i.valida_al,
         i.url_fonte, i.controlli, i.stato, i.motivo_rifiuto, i.creato_il,
         p.ragione_sociale, p.partita_iva, p.livello_fiducia,
         n.nome as negozio_nome, n.catena_id, n.comune
    from public.invii_partner i
    join public.partner_supermercati p on p.id = i.partner_id
    join public.negozi n on n.id = i.negozio_id
   where i.stato in ('in_attesa', 'approvata');

-- ---------------------------------------------------------------------------
-- 6. Sicurezza (RLS e permessi sulle funzioni)
-- ---------------------------------------------------------------------------

alter table public.partner_supermercati enable row level security;
alter table public.partner_negozi enable row level security;
alter table public.chiavi_api_partner enable row level security;
alter table public.invii_partner enable row level security;

create policy admin_tutto on public.partner_supermercati
  for all using (public.e_admin()) with check (public.e_admin());
create policy admin_tutto on public.partner_negozi
  for all using (public.e_admin()) with check (public.e_admin());
create policy admin_tutto on public.chiavi_api_partner
  for all using (public.e_admin()) with check (public.e_admin());
create policy admin_tutto on public.invii_partner
  for all using (public.e_admin()) with check (public.e_admin());

-- Consente al pannello admin operazioni su catalogo/offerte/pubblicazioni anche via client.
create policy admin_inserimento on public.offerte
  for insert with check (public.e_admin());
create policy admin_eliminazione on public.offerte
  for delete using (public.e_admin());
create policy admin_tutto on public.pubblicazioni
  for all using (public.e_admin()) with check (public.e_admin());
create policy admin_scrittura on public.prodotti
  for insert with check (public.e_admin());
create policy admin_aggiornamento on public.prodotti
  for update using (public.e_admin()) with check (public.e_admin());
create policy admin_scrittura on public.gruppi
  for insert with check (public.e_admin());

-- Permessi RPC. Le funzioni di amministrazione controllano e_admin() al loro interno; quelle senza
-- grant (autentica_chiave_partner, registra_invii_partner, pubblica_invio_partner) le può
-- eseguire solo service_role, cioè la Edge Function.
grant execute on function public.richiedi_accesso_partner(
  text, text, text, bigint[], text, text, text, text) to anon, authenticated;
grant execute on function public.verifica_partner(bigint, text, text, text, text, boolean) to authenticated;
grant execute on function public.registra_chiave_api_partner(bigint, text, text, text, timestamptz) to authenticated;
grant execute on function public.revoca_chiave_api_partner(bigint) to authenticated;
grant execute on function public.approva_riga_estratta(
  bigint, bigint, text, numeric, numeric, boolean, text, date, date, boolean) to authenticated;
grant execute on function public.scarta_riga_estratta(bigint, text) to authenticated;
grant execute on function public.approva_invio_partner(bigint, bigint) to authenticated;
grant execute on function public.rifiuta_invio_partner(bigint, text) to authenticated;

grant select on public.coda_revisione_righe, public.coda_invii_partner to authenticated;
grant select, insert, update, delete on
  public.partner_supermercati,
  public.partner_negozi,
  public.chiavi_api_partner,
  public.invii_partner
to authenticated;
grant insert, update, delete on public.offerte, public.pubblicazioni, public.prodotti, public.gruppi to authenticated;
