# SuperMarkettiamo – Architettura di sistema

Dicembre 2026 · bozza v1 · da leggere insieme a *SuperMarkettiamo – Documento di prodotto.md*

## Sintesi

Il sistema ha due metà che si parlano solo attraverso il database:

1. **Il percorso di scrittura (la "fabbrica dei prezzi")**: ogni giorno scarica i volantini, li legge con Claude, controlla i dati e, dopo una revisione umana veloce, pubblica le offerte. È lento per scelta (lavora in lotti, risultati entro 24 ore) ed è dove si concentrano costi, errori e lavoro.
2. **Il percorso di lettura (l'app)**: mostra le offerte vicine e confronta la lista. È semplice, economico e deve essere veloce. Le offerte cambiano al massimo una volta al giorno, quindi quasi tutto si può mettere in cache.

Le decisioni principali, ognuna spiegata più avanti:

| # | Decisione | In una riga |
| --- | --- | --- |
| D1 | Supabase (Postgres + PostGIS) come unico backend | Un solo servizio per database, login, file e API; nessun server da gestire |
| D2 | Staging separato dalla pubblicazione | I dati letti dall'AI non arrivano mai all'utente senza passare controlli e revisione |
| D3 | Pipeline a "macchina a stati" con un job breve ogni 30 minuti | Ogni volantino avanza di un passo per volta; un errore blocca un volantino, non tutto |
| D4 | Pipeline multi-provider con AI economiche/cinesi + MinerU e verifica incrociata | **Qwen2.5-VL / GLM-4.5V / DeepSeek-VL2 / Gemini Flash** o self-hosted (**MinerU / vLLM**) (~0,0003–0,0015 $/pagina), con doppio modello sulle righe dubbie |
| D5 | Il confronto della lista gira sul telefono | Funziona offline al supermercato, la lista non lascia il telefono, costo server zero |
| D6 | "Pacchetto offerte della zona" scaricato e messo in cache dall'app | Una richiesta a settimana per utente invece di dieci a sessione |
| D7 | Tabella di alias per abbinare i prodotti | Ogni abbinamento confermato da una persona vale per sempre: la revisione cala settimana dopo settimana |
| D8 | I PDF originali sono la fonte di verità | Si può sempre rileggere tutto con un modello migliore o regole nuove |

---

## 1. Requisiti

### Funzionali (MVP v0.1, dal documento di prodotto)

- Offerte della settimana nei negozi vicini, filtrabili per catena.
- Ricerca di un prodotto con il prezzo in offerta per negozio, prezzo al kg/litro e validità.
- Lista dei prodotti abituali: prodotto esatto oppure "qualsiasi marca" (gruppo di prodotti equivalenti).
- Negozio più conveniente per la lista intera, con apertura in Google/Apple Maps.
- "Segnala errore" su ogni prezzo; fonte e date sempre visibili.
- Pannello di amministrazione per rivedere le righe estratte prima della pubblicazione.

Arrivano dopo e l'architettura deve lasciarli possibili senza riscritture: percorso a più tappe e notifiche (v0.2), carte fedeltà e buoni (v0.3), ricette (Premium).

### Non funzionali, con obiettivi misurabili

| Requisito | Obiettivo MVP | Come si misura |
| --- | --- | --- |
| Correttezza dei prezzi pubblicati | ≥ 98% delle righe giuste (prodotto, prezzo, carta, date) | Campione casuale del 5% ricontrollato a mano ogni settimana + segnalazioni |
| Copertura | ≥ 90% dei prodotti del volantino pubblicati | Righe pubblicate / righe stimate per volantino |
| Freschezza | Offerte online entro 36 ore dall'uscita del volantino | `pubblicato_il − scoperto_il` per volantino |
| Latenza app | Home e confronto < 300 ms dopo il primo avvio (dati in cache); < 1,5 s a freddo su 4G | Strumentazione nell'app (Sentry performance) |
| Disponibilità | 99,5% per la lettura; la pipeline può fermarsi per ore senza danni | Uptime di Supabase + controllo esterno |
| Costo | < 50 €/mese in fase Napoli (AI + infrastruttura) | Fatture mensili, costo AI per pagina dai log |
| Privacy | GDPR dal primo giorno: posizione non salvata, lista sul telefono, cancellazione account | Revisione prima del lancio |

### Vincoli

- **Squadra**: una persona (Matteo) con Claude come aiuto per scrivere il codice. Ogni componente in più è manutenzione in più: si sceglie sempre l'opzione gestita.
- **Budget**: quasi zero all'inizio; i costi devono crescere con gli utenti, non prima.
- **Stack già deciso**: React Native + Expo (app, già in `mobile/`), Supabase, Python per la pipeline.
- **Legali**: si pubblicano solo dati testuali (mai le immagini del volantino), con link alla fonte; parere legale prima del lancio pubblico.

### Stima dei carichi

Tutte le cifre sono ipotesi per capire gli ordini di grandezza, non previsioni.

| Fase | Utenti attivi al mese | Richieste/s (media → picco sabato mattina) | Pagine di volantino al mese | Righe estratte al mese | Offerte attive in un dato momento |
| --- | --- | --- | --- | --- | --- |
| Napoli | 1.000–10.000 | 0,3 → 3 | 3.000–6.000 | 100–200 mila | ~10–20 mila |
| Campania | 10–50 mila | 1,5 → 15 | 6.000–12.000 | 200–400 mila | ~30–50 mila |
| Italia | 200 mila–1 milione | 15 → 150 | 60–150 mila (dopo la deduplica: −30/60%) | 2–4 milioni | ~300–500 mila |

Conti: 2 sessioni a settimana per utente, ~8 richieste a sessione, picco ×10 rispetto alla media; ~30 prodotti per pagina. Conclusione: **la lettura è leggera anche su scala nazionale** (150 richieste/s sono poche per Postgres, ancora meno con la cache). **Il problema vero è il percorso di scrittura**: volume di pagine, qualità dell'estrazione, ore di revisione.

---

## 2. Architettura ad alto livello

```
                         PERCORSO DI SCRITTURA (asincrono, una volta al giorno)
 ┌───────────────┐   ┌──────────────┐   ┌──────────────┐   ┌───────────────┐   ┌──────────────┐
 │ Siti catene   │──►│ Connettori   │──►│ Rendering    │──►│ Estrazione AI │──►│ Controlli    │
 │ (volantini    │   │ (1 per       │   │ PDF→pagine   │   │ Haiku batch   │   │ automatici   │
 │  PDF/HTML)    │   │  catena)     │   │ + testo PDF  │   │ (+ Sonnet su  │   │ + abbinamento│
 └───────────────┘   └──────┬───────┘   │ + dedup hash │   │  pagine dubbie)│   │ al catalogo  │
                            │           └──────┬───────┘   └───────┬───────┘   └──────┬───────┘
                            ▼                  ▼                   ▼                  ▼
                    ┌─────────────────────────────────────────────────────────────────────────┐
                    │                    SUPABASE                                              │
                    │  Storage (privato): PDF, pagine PNG   Postgres + PostGIS:                │
                    │                                       staging  ──revisione──►  pubblicato│
                    └───────────────▲─────────────────────────────┬──────────────────┬────────┘
                                    │ approva / corregge          │ RPC (PostgREST)   │ Auth
                            ┌───────┴────────┐            ┌───────▼──────────────────▼──┐
                            │ Pannello admin │            │ App Expo (iOS / Android)    │
                            │ (web, solo     │            │ cache del "pacchetto zona", │
                            │  amministratori)│            │ confronto lista in locale   │
                            └────────────────┘            └──────────────┬──────────────┘
                                    ▲                                    │ "Segnala errore"
                                    └────────── coda di revisione ◄──────┘
                         PERCORSO DI LETTURA (sincrono, ogni apertura dell'app)
```

| Componente | Tecnologia | Ospitato su | Responsabilità |
| --- | --- | --- | --- |
| App | Expo SDK 58, Expo Router, supabase-js | Store + aggiornamenti OTA con EAS Update | UI, cache offerte, lista abituale, confronto |
| Database | Postgres con PostGIS, `pg_trgm`, `unaccent` | Supabase | Dati, regole di accesso (RLS), funzioni RPC |
| File | Supabase Storage (bucket privati) | Supabase | PDF originali e pagine renderizzate |
| Login | Supabase Auth, accesso anonimo al primo avvio | Supabase | Identità per sincronizzare la lista e limitare le segnalazioni |
| Pipeline | Python 3.12, `httpx`, `pydantic`, `pypdfium2`, `pdfplumber` | GitHub Actions (cron) / worker locale | Connettori, rendering, estrazione multi-modello (Qwen-VL/GLM-VL/DeepSeek/MinerU), verifica a 3 livelli |
| API Partner | Supabase Edge Function (`supabase/functions/partner-offerte/`) | Supabase Edge | Onboarding partner, verifica chiave SHA-256 scoped per negozio, invio JSON/CSV |
| Pannello admin | Web app React + Vite (`admin/`) | Hosting statico gratuito | Revisione righe, coda segnalazioni, verifica partner, chiavi API e invii diretti |
| Monitoraggio | Sentry (app e admin), tabella `eventi_pipeline`, riepilogo giornaliero via email/Telegram | — | Errori, qualità, costi |

---

## 3. Modello dei dati

Il principio è **staging separato dal pubblicato** (D2): le tabelle a sinistra contengono quello che la pipeline *pensa* di aver letto; `offerte` contiene solo quello che è stato controllato.

```
catene ─┬─< negozi >── zone_volantino ─< volantini ─< pagine ─< righe_estratte ──► offerte
        │                                                             │              ▲
        └─< alias_prodotto >── prodotti >── gruppi                    └──abbinamento─┘
utenti(auth) ─< liste ─< voci_lista          offerte ─< segnalazioni >── utenti
```

```sql
-- Anagrafica
create table catene (
  id text primary key,                  -- 'conad', 'lidl'...
  nome text not null,
  sito text,
  attiva boolean not null default true
);

-- Molte catene (soprattutto in franchising) fanno volantini diversi per zona o negozio.
create table zone_volantino (
  id bigint generated always as identity primary key,
  catena_id text not null references catene,
  nome text not null                    -- 'Napoli città', 'Campania nord'...
);

create table negozi (
  id bigint generated always as identity primary key,
  catena_id text not null references catene,
  zona_volantino_id bigint references zone_volantino,
  nome text not null,
  indirizzo text,
  posizione geography(point, 4326) not null
);
create index on negozi using gist (posizione);

-- Catalogo
create table gruppi (                   -- prodotti "equivalenti": pasta di semola, passata...
  id bigint generated always as identity primary key,
  nome text not null,
  unita text not null check (unita in ('kg', 'l', 'pz'))
);

create table prodotti (
  id bigint generated always as identity primary key,
  gruppo_id bigint not null references gruppi,
  marca text,
  nome text not null,
  quantita numeric not null,            -- nell'unità del gruppo: 0.5 (kg), 1 (l), 6 (pz)
  formato text not null,                -- com'è scritto: '500 g', '6 x 1,5 l'
  ean text unique                       -- da Open Food Facts, quando noto
);
-- unaccent() non è IMMUTABLE e non si può usare in un indice: serve il classico wrapper.
create function f_unaccent(t text) returns text
  language sql immutable parallel safe strict
  return public.unaccent('public.unaccent'::regdictionary, t);
create index on prodotti using gin (f_unaccent(lower(coalesce(marca, '') || ' ' || nome)) gin_trgm_ops);

-- "Come la catena X scrive questo prodotto" → prodotto. Cresce a ogni conferma umana (D7).
create table alias_prodotto (
  catena_id text not null references catene,
  testo_normalizzato text not null,
  prodotto_id bigint not null references prodotti,
  confermato_da uuid, confermato_il timestamptz default now(),
  primary key (catena_id, testo_normalizzato)
);

-- Staging: volantini, pagine, righe lette dall'AI
create table volantini (
  id bigint generated always as identity primary key,
  catena_id text not null references catene,
  zona_volantino_id bigint references zone_volantino,
  url_fonte text not null,
  hash_pdf text,                         -- unico per catena e zona: lo stesso PDF non si rilegge
  valido_dal date, valido_al date,
  stato text not null default 'scoperto',  -- vedi macchina a stati, §5
  errore text,
  tentativi int not null default 0,
  scoperto_il timestamptz default now(), pubblicato_il timestamptz
);

create table pagine (
  id bigint generated always as identity primary key,
  volantino_id bigint not null references volantini,
  numero int not null,
  percorso_immagine text not null,      -- nello Storage privato
  hash_immagine text not null,          -- pagine identiche tra zone/settimane → una sola lettura
  testo_pdf text,                       -- strato di testo del PDF, se esiste
  stato text not null default 'da_leggere',
  unique (volantino_id, numero)
);

create table righe_estratte (
  id bigint generated always as identity primary key,
  pagina_id bigint not null references pagine,
  dati jsonb not null,                  -- output grezzo del modello, per audit e rilettura
  nome_letto text, marca_letta text, formato_letto text,
  prezzo numeric, prezzo_prima numeric, prezzo_unitario_letto numeric,
  solo_con_carta boolean, valido_dal date, valido_al date,
  riquadro int[4],                      -- x, y, larghezza, altezza sulla pagina (per la revisione)
  modello text not null,                -- 'claude-haiku-5-5' / 'claude-sonnet-5-5'
  controlli jsonb not null default '{}',-- esito di ogni regola automatica
  prodotto_id bigint references prodotti,
  abbinamento text,                     -- 'alias' | 'automatico' | 'llm' | 'manuale'
  stato text not null default 'da_controllare' -- → 'da_rivedere' | 'approvata' | 'scartata'
);

-- Pubblicato: quello che legge l'app
create table offerte (
  id bigint generated always as identity primary key,
  riga_id bigint not null references righe_estratte,
  volantino_id bigint not null references volantini,
  catena_id text not null references catene,
  zona_volantino_id bigint references zone_volantino,
  prodotto_id bigint not null references prodotti,
  prezzo numeric not null check (prezzo > 0),
  prezzo_prima numeric check (prezzo_prima is null or prezzo_prima > prezzo),
  solo_con_carta boolean not null,
  valida_dal date not null, valida_al date not null,
  pubblicata_il timestamptz not null default now()
);
create index on offerte (zona_volantino_id, valida_al);
create index on offerte (prodotto_id, valida_al);

create table pubblicazioni (            -- ogni pubblicazione alza la versione dei dati
  id bigint generated always as identity primary key,
  volantino_id bigint references volantini,
  creata_il timestamptz default now()
);

-- Dati utente (RLS: ognuno vede solo i propri)
create table voci_lista (
  id bigint generated always as identity primary key,
  utente_id uuid not null default auth.uid(),
  prodotto_id bigint references prodotti,
  gruppo_id bigint references gruppi,
  confezioni int not null default 1 check (confezioni between 1 and 20),
  check ((prodotto_id is null) <> (gruppo_id is null))
);

create table segnalazioni (
  id bigint generated always as identity primary key,
  offerta_id bigint not null references offerte,
  utente_id uuid not null default auth.uid(),
  motivo text not null check (motivo in ('prezzo', 'prodotto', 'date', 'non_trovato', 'altro')),
  nota text,
  stato text not null default 'aperta',
  creata_il timestamptz default now()
);
```

Il modello in `mobile/src/data/types.ts` è già allineato a questo schema (catene, negozi, gruppi, prodotti, offerte, voci della lista): il passaggio dai dati di esempio a Supabase cambia le funzioni di `src/lib/catalogo.ts`, non le schermate.

---

## 4. API

Nessun server applicativo: l'app chiama Supabase direttamente. Le letture complesse sono **funzioni Postgres esposte come RPC**, le scritture dell'utente passano per le tabelle protette da RLS.

| Chiamata | Tipo | Chi | Cosa restituisce |
| --- | --- | --- | --- |
| `pacchetto_zona(lat, lng, raggio_km)` | RPC, lettura | App | Negozi vicini, offerte valide di quelle catene/zone, i prodotti e i gruppi citati, `versione` |
| `versione_zona(lat, lng, raggio_km)` | RPC, lettura | App | Solo il numero di versione: l'app riscarica il pacchetto solo se è cambiato |
| `cerca_prodotti(testo, limite)` | RPC, lettura | App | Prodotti del catalogo (anche non in offerta), per aggiungerli alla lista |
| `voci_lista` | Tabella, RLS | App | La lista sincronizzata (facoltativa nell'MVP, necessaria per le notifiche v0.2) |
| `segnalazioni` | Tabella, RLS, insert | App | Nuova segnalazione; max 20 al giorno per utente (controllo nella policy) |
| `approva_riga_estratta(…)`, `scarta_riga_estratta(…)` | RPC, ruolo admin | Pannello | Pubblicazione transazionale: riga approvata → `offerte`, nuova riga in `pubblicazioni`. Una riga si lavora una volta sola |
| `registra_invii_partner(…)` | RPC, solo service role | Edge Function `partner-offerte` | Offerte dei partner in un'unica transazione; la stessa richiesta ripetuta non crea doppioni |

Esempio di contratto per la chiamata principale:

```sql
create function pacchetto_zona(lat double precision, lng double precision, raggio_km int default 5)
returns jsonb language sql stable as $$ ... $$;
-- security invoker (default): legge con i permessi dell'utente, quindi valgono le policy RLS
-- (lettura pubblica su catene, negozi, prodotti, gruppi e sulle offerte valide).
```

```json
{
  "versione": 1842,
  "generato_il": "2026-12-09T06:00:00Z",
  "negozi":   [{ "id": 12, "catena_id": "conad", "nome": "Conad Vomero", "lat": 40.8466, "lng": 14.2266, "distanza_km": 0.41 }],
  "offerte":  [{ "id": 90211, "prodotto_id": 311, "catena_id": "conad", "prezzo": 0.89, "prezzo_prima": 1.29,
                 "solo_con_carta": true, "valida_dal": "2026-12-05", "valida_al": "2026-12-15", "fonte": "Volantino Conad – Napoli" }],
  "prodotti": [{ "id": 311, "gruppo_id": 4, "marca": "Barilla", "nome": "Spaghetti n.5", "quantita": 0.5, "formato": "500 g" }],
  "gruppi":   [{ "id": 4, "nome": "Pasta di semola", "unita": "kg" }]
}
```

Dimensione stimata: Napoli con 6 catene ≈ 2.000 offerte ≈ 150–250 KB compressi; Italia in una città grande con 20 catene ≈ 6.000 offerte ≈ 600 KB. Si scarica al massimo una volta al giorno.

La **posizione** arriva arrotondata a 3 decimali (~100 m) e non viene salvata né scritta nei log.

---

## 5. Approfondimenti

### 5.1 La pipeline dei volantini

**Un job breve ogni 30 minuti, non un grande script settimanale (D3).** Ogni volantino ha uno stato nel database; il job (`python -m pipeline tick`) prende i volantini pronti per il passo successivo, fa quel passo e salva il nuovo stato. Così ogni esecuzione dura pochi minuti (adatta a GitHub Actions), un volantino rotto non blocca gli altri, e rilanciare è sempre sicuro.

```
scoperto ─► scaricato ─► pagine_pronte ─► in_lettura ─► letto ─► controllato ─► in_revisione ─► pubblicato
    │            │              │               │                       │
    └────────────┴──────────────┴───────────────┴──► errore (con motivo; dopo 3 tentativi serve una persona)
```

| Passo | Cosa fa | Note |
| --- | --- | --- |
| Scoperta | Ogni connettore elenca i volantini pubblicati dalla sua catena | Un file Python per catena con due funzioni: `scopri()` e `scarica()`. Allarme se una catena non ha volantini nuovi da 8 giorni: di solito il sito è cambiato |
| Download | Scarica il PDF, calcola l'hash, scarta i doppioni | Rispetta i termini d'uso di ogni sito; pause tra le richieste |
| Rendering | PDF → PNG per pagina, più lo strato di testo se c'è | `pypdfium2` (licenza permissiva; evitare PyMuPDF, che è AGPL). Pagine a ~1630×2300 px: vedi §5.2 |
| Deduplica | Hash di ogni pagina; se la stessa pagina è già stata letta (altra zona o settimana prima) si copiano le righe | Su scala nazionale toglie il 30–60% delle letture (stima del documento di prodotto) |
| Lettura AI | Modelli AI economici/cinesi (Qwen2.5-VL, GLM-4.5V, DeepSeek) o MinerU; secondo modello su righe dubbie | Vedi §5.2 |
| Controlli | Regole gratuite su ogni riga | Vedi §5.3 |
| Abbinamento | Riga → prodotto del catalogo | Vedi §5.4 |
| Revisione | Le righe incerte vanno nel pannello | 100% nelle prime 2 settimane di ogni catena, poi solo le incerte + campione del 5% |
| Pubblicazione | Transazione: righe approvate → `offerte`, nuova versione | Un volantino si pubblica quando ≥ 95% delle righe sono decise; le righe ancora incerte restano fuori |

**Coda di lavoro senza componenti in più.** I passi si prendono dal database con `select … for update skip locked`: è una coda affidabile dentro Postgres. Redis o SQS servono solo se un giorno ci saranno molti worker in parallelo.

### 5.2 Lettura multi-modello a basso costo e verifica a 3 livelli

Per abbattere i costi rispetto ai modelli frontier pur mantenendo affidabilità > 90% sui volantini PDF, la pipeline (`pipeline/pipeline/estrattori/` e `pipeline/pipeline/verifica.py`) supporta un'architettura **multi-provider** via HTTP OpenAI-compatible + adapter open-source:

- **Modelli cloud economici e cinesi**: `qwen-vl` (**Qwen2.5-VL-72B-Instruct** via DashScope/SiliconFlow/OpenRouter, ~0,0005–0,001 $/pagina, eccellente su tabelle e layout), `glm-vl` (**GLM-4.5V / GLM-4V-Flash**), `deepseek` (**DeepSeek-VL2** / `deepseek-chat` su testo OCR) e `gemini-flash`.
- **Self-hosted / Open-source GitHub**: adapter per **MinerU** (`opendatalab/MinerU`) per estrazione layout PDF → Markdown/JSON, ed endpoint `locale` (vLLM / Ollama / SGLang) per eseguire Qwen2.5-VL, PaddleOCR-VL o GLM-OCR a costo API zero.
- **Verifica a 3 livelli (`verifica.py`)**:
  1. Controlli deterministici su ogni riga (`controlli.py`: prezzo plausibile, prezzo unitario ±3%, sconto 5–70%, formato riconosciuto, date nel volantino, riscontro sullo strato `testo_pdf`).
  2. **Verifica incrociata su secondo modello**: se una pagina ha righe con check falliti o `confidenza < 0.85`, viene rieseguita con un modello diverso (es. primario `qwen-vl` → verificatore `glm-vl`), confrontando prezzo e formato (`verifica_secondaria`).
  3. **Revisione admin**: ogni riga con disaccordo o check fallito finisce in stato `da_rivedere` nella coda del pannello `admin/` per approvazione rapida con foto della pagina e bounding box.

### 5.2-bis API Partner Supermercati e Verifica Identità

I supermercati che collaborano possono inviare direttamente i prezzi dei propri punti vendita in **JSON o CSV** tramite la Edge Function `supabase/functions/partner-offerte/` (vedi [docs/api-partner.md](docs/api-partner.md)), evitando errori di lettura dei volantini:

1. **Richiesta e Verifica Identità**: il supermercato invia ragione sociale, Partita IVA (validata anche con cifra di controllo), email aziendale, eventuale PEC/sito HTTPS e la lista di `negozio_id` tramite `POST /richiesta` (RPC `richiedi_accesso_partner`), ricevendo un `codice_verifica` (`SMK-VERIFY-...`). Lo stato resta `in_attesa` finché un amministratore dal pannello `admin/` non verifica l'identità (visura camerale, PEC, DNS, chiamata o contratto) e approva esplicitamente i singoli `partner_negozi` via `verifica_partner`.
2. **Chiavi API scoped**: per i partner `verificato`, l'admin genera una chiave `smk_live_...` mostrata **una sola volta**; Postgres salva esclusivamente `prefisso` e `hash_chiave` SHA-256 (`chiavi_api_partner`).
3. **Isolamento per negozio e coda di moderazione**: ogni chiamata `POST /offerte` verifica che ogni `negozio_id` appartenga ai `negozi_autorizzati` del partner (`403 FORBIDDEN_STORE` altrimenti), applica i controlli automatici e i vincoli legali (nessun campo immagine, `url_fonte` HTTPS obbligatorio) e salva in `invii_partner`. I nuovi partner partono con `livello_fiducia = 'revisione_obbligatoria'` (approvazione admin prima della pubblicazione); solo i partner fidati promossi a `pubblicazione_diretta` pubblicano subito le righe valide con `prodotto_id` noto e tutti i controlli superati (`offerte.origine = 'partner_api'`).

### 5.3 Controlli automatici

Ogni riga riceve un esito per regola (salvato in `righe_estratte.controlli`). Una riga che ne fallisce anche uno va in revisione.

| Regola | Esempio di errore che trova |
| --- | --- |
| Prezzo al kg coerente con prezzo e formato (±3%) | Prezzo di un prodotto vicino attribuito a quello sbagliato |
| Prezzo barrato > prezzo, sconto tra 5% e 70% | Prezzi invertiti, "1+1" letto come prezzo |
| Prezzo nell'intervallo plausibile del gruppo | 12,90 € per 500 g di pasta |
| Date dentro la validità del volantino | Date di un altro volantino o anno sbagliato |
| Confronto con la stessa catena la settimana prima | Prezzo che cambia del 60% senza motivo |
| Confronto con le altre catene | Prezzo fuori scala rispetto a tutti |
| Abbinamento al catalogo sicuro (§5.4) | Prodotto non riconosciuto |

### 5.4 Abbinamento ai prodotti del catalogo

È il punto in cui la revisione si accumula, quindi deve imparare (D7):

1. **Normalizzazione**: minuscole, niente accenti, formato estratto con regole ("6 x 1,5 l" → 9 l).
2. **Alias**: se la catena ha già scritto esattamente così un prodotto confermato, l'abbinamento è immediato.
3. **Candidati**: ricerca per somiglianza (`pg_trgm`) su marca + nome, filtrata per formato compatibile (±5%). Se il primo candidato è molto più simile del secondo, abbinamento automatico.
4. **Scelta con Claude**: altrimenti Haiku sceglie tra i 5 candidati migliori o risponde "nessuno" (output strutturato con l'elenco degli id ammessi). Questo abbinamento va confermato da una persona la prima volta.
5. **Conferma**: ogni conferma crea un alias. Dalla seconda settimana in poi la stessa catena ripete in gran parte gli stessi prodotti, quindi la revisione cala.

Un prodotto nuovo si crea dal pannello; il gruppo di equivalenza viene proposto da Claude e confermato. Il codice a barre da Open Food Facts si aggiunge quando lo si trova, ma non è necessario per funzionare: i volantini quasi mai mostrano l'EAN.

### 5.5 Il confronto gira sul telefono (D5)

Il codice di oggi (`mobile/src/lib/confronto.ts`) resta: l'app scarica il pacchetto della zona (§4) e calcola la classifica in locale. Una lista di 8–30 voci su 6–20 catene sono poche centinaia di operazioni.

| | Sul telefono (scelto) | Funzione sul server |
| --- | --- | --- |
| Funziona senza rete al supermercato | Sì | No |
| La lista lascia il telefono | No (privacy migliore) | Sì, a ogni confronto |
| Costo server | Zero | Cresce con gli utenti |
| Cambiare l'algoritmo | Aggiornamento OTA con EAS Update, minuti | Immediato |
| Rischio | Versioni vecchie dell'app con logica vecchia | Nessuno |

**Totale per negozio e split su due negozi** (`mobile/src/lib/confronto.ts`, testato in `src/lib/__tests__/`):

- per ogni voce si sceglie l'offerta migliore del negozio (prezzo al kg/litro per le voci "qualsiasi marca");
- se il negozio non ha la voce in offerta, entra nel totale con il **prezzo pieno stimato della zona** (mediana dei prezzi barrati, altrimenti dei prezzi in offerta), segnato come stimato: sommare zero premierebbe il negozio con meno offerte;
- le voci senza nessun prezzo in zona sono escluse da tutti i totali e mostrate a parte;
- si ordina per `totale + viaggio`, con viaggio = km in linea d'aria × 1,3 × 0,25 €/km (andata e ritorno; per lo split casa → A → B → casa);
- lo split prova tutte le coppie dei migliori 40 negozi (dopo aver tenuto il più vicino tra quelli della stessa catena con le stesse offerte) e si propone solo se batte il miglior negozio singolo di almeno 2 €, viaggio incluso.

Il percorso a 3–4 tappe della v0.2 resta abbastanza leggero da girare sul telefono. Le **notifiche** della v0.2 invece richiedono che il server conosca la lista: si sincronizza `voci_lista` solo per chi le attiva, con consenso esplicito.

### 5.5-bis Tracciamento del risparmio

"Ho fatto la spesa qui" registra le righe comprate in offerta (le stimate no: non sappiamo quanto sono state pagate). Il risparmio di una riga è `prezzo di riferimento − prezzo pagato`, mai negativo, con il riferimento scelto in quest'ordine: prezzo barrato dell'offerta, mediana dei barrati dello stesso prodotto nella zona, mediana dei prezzi in offerta della zona.

| | Dove | Note |
| --- | --- | --- |
| Spese e contatore del mese | Telefono (`mobile/src/state/risparmio.tsx`) | Funziona offline e in demo |
| Sincronizzazione | RPC `registra_spesa(negozio, righe, quando, id_client)` | Il server rilegge prezzi e date dalle offerte pubblicate e **ricalcola** le cifre; `id_client` rende idempotenti i ritentativi; max 20 spese al giorno, fino a 7 giorni di ritardo |
| Riepilogo | RPC `riepilogo_risparmio(mese)` | Mese del calendario di Roma, più il totale da sempre |
| Privacy | Tabelle `spese` e `righe_spesa` con RLS | Ognuno legge e cancella solo le proprie; nessuna scrittura diretta, solo via RPC |

### 5.6 Cache

| Livello | Cosa | Durata | Invalidazione |
| --- | --- | --- | --- |
| App | Pacchetto della zona, salvato sul telefono | Finché `versione_zona` non cambia; controllo all'apertura, al massimo ogni 6 ore | Nuova riga in `pubblicazioni` |
| App | Lista abituale | Permanente, sul telefono | — |
| Database | Nessuna cache dedicata in fase Napoli | — | — |
| Fase Italia | Pacchetti precalcolati come file JSON statici per cella di griglia (es. geohash a 5 caratteri, ~5 km) su una CDN | Fino alla prossima pubblicazione | La pipeline rigenera i file delle celle toccate |

Con i file statici la lettura non tocca più il database: 150 richieste/s diventano traffico CDN, quasi gratuito.

### 5.7 Errori e ripetizioni

- **Connettori**: 3 tentativi con attesa crescente; poi stato `errore` e allarme. Il sito che cambia è normale, non un'emergenza: le offerte già pubblicate restano valide fino a `valida_al`.
- **API di Claude**: l'SDK ripete da solo gli errori temporanei; nei batch le richieste `errored` o `expired` si rimettono nel lotto successivo; dopo 2 fallimenti la pagina va in revisione manuale. Una risposta che non rispetta i controlli non è un errore tecnico: va a Sonnet o in revisione.
- **Idempotenza**: ogni passo è identificato da hash (PDF, pagina) e da stato; rilanciare il job non crea doppioni.
- **App**: se il pacchetto non si aggiorna, si usa quello in cache con la scritta "aggiornato il …"; le offerte scadute vengono nascoste in locale guardando `valida_al`.

### 5.8 Sicurezza e privacy

- RLS attiva su tutte le tabelle. L'app usa solo la chiave pubblica; la chiave di servizio sta solo nei segreti della pipeline. Gli amministratori sono riconosciuti da un ruolo nel token di accesso.
- Bucket dello Storage privati: i PDF e le pagine non sono mai serviti all'app (vincolo legale sulle immagini).
- Accesso anonimo al primo avvio, collegabile più tardi a email/Apple/Google. "Elimina i miei dati" cancella utente, lista e segnalazioni.
- Posizione: mai salvata; arrotondata nelle richieste.
- Database: estensioni nello schema `extensions`; nessuna funzione eseguibile per default (permessi dati uno per uno); le segnalazioni e le accettazioni del disclaimer prendono data e stato dal server anche se inserite direttamente via API; tetto di 500 voci per lista; ogni modifica alle offerte pubblicate finisce in `registro_offerte` (solo admin).
- Pipeline: scarica solo in https dai domini ufficiali della catena (`host_ammessi`), controlla dominio e robots.txt a ogni redirect, max 60 MB, solo file che iniziano con `%PDF-`. robots.txt in errore 5xx = non si legge (RFC 9309).
- CI con token in sola lettura; Dependabot per pip, npm e GitHub Actions.
- v0.3, carte fedeltà: foto in un bucket privato per utente, numeri della carta cifrati, cancellabili.

---

## 6. Crescita e affidabilità

| | Napoli | Campania | Italia |
| --- | --- | --- | --- |
| Pipeline | GitHub Actions, cron ogni 30 min | Uguale, più connettori | Worker in container (es. Cloud Run Jobs o Fly.io) che leggono la coda in Postgres; più worker in parallelo |
| Database | Supabase piano base | Piano a pagamento con backup giornalieri e ripristino a un istante | `offerte` e `righe_estratte` partizionate per mese; eventuale replica in lettura |
| Lettura | RPC diretta | RPC + cache nell'app | File statici per cella su CDN (§5.6) |
| File | Supabase Storage | Uguale | Storage con costo d'uscita basso (es. Cloudflare R2); immagini delle pagine tenute 90 giorni, PDF 1 anno |
| Revisione | Matteo, 10–20 ore/mese | 15–30 ore/mese | 1 persona dedicata, obiettivo 3–5% di pagine controllate |

**Ridondanza.** Non serve alta disponibilità attiva: se la pipeline si ferma un giorno, le offerte restano valide. I PDF originali sono la fonte di verità (D8): anche perdendo le tabelle di staging, si ricostruisce tutto rileggendoli. Il rischio da coprire è il database pubblicato, coperto dai backup del piano a pagamento.

**Monitoraggio e allarmi.**

| Segnale | Soglia di allarme |
| --- | --- |
| Catena senza volantini nuovi | > 8 giorni |
| Volantini in `errore` | > 0 da più di 24 ore |
| Righe che falliscono i controlli | > 25% in un volantino (prompt o sito cambiati) |
| Coda di revisione | > 48 ore di attesa |
| Segnalazioni | > 5 ogni 1.000 offerte viste in una settimana |
| Costo AI per pagina | > 0,01 $ di media in un giorno |
| Copertura | Una zona con meno della metà delle catene attive con offerte valide |
| App | Crash > 1% delle sessioni; caricamento del pacchetto > 2 s al 95° percentile |

Un riepilogo ogni mattina (volantini nuovi, pagine lette, costo, coda di revisione, segnalazioni) via email o Telegram vale più di una dashboard che nessuno apre.

---

## 7. Compromessi espliciti

| Scelta | Alternativa scartata | Perché | Quando rivederla |
| --- | --- | --- | --- |
| Supabase | Firebase; backend proprio (FastAPI) | Postgres + PostGIS servono davvero (distanze, SQL, controlli); niente server da gestire | Se le funzioni RPC diventano troppe e difficili da testare: un piccolo servizio API davanti |
| Pipeline su GitHub Actions | Supabase Edge Functions; server sempre acceso | Gratis o quasi, log e segreti già pronti, Python nativo; i job sono brevi grazie alla macchina a stati | Quando i minuti non bastano o servono più worker: container |
| Batch (24 ore) | Chiamate immediate | −50% di costo; i volantini non hanno fretta | Mai per la lettura di routine; immediato solo per rileggere una pagina dal pannello |
| Haiku + Sonnet in cascata | Solo Sonnet; solo Haiku | Sonnet su tutto costa ~20 volte di più; solo Haiku lascia errori sulle pagine affollate | Da decidere coi numeri del set di prova: se Haiku a effort medio basta, la cascata si semplifica |
| Confronto sul telefono | Confronto sul server | Offline, privacy, costo zero | Se serve la stessa logica sul web o nelle notifiche: estrarla in una funzione condivisa |
| Coda in Postgres | Redis, SQS | Un componente in meno | Oltre ~10 worker o migliaia di job al minuto |
| Alias + somiglianza + Claude | Solo codici a barre | I volantini non mostrano l'EAN | Se arrivano feed dalle catene con l'EAN: abbinamento diretto |
| Staging e pubblicato nello stesso database | Due database | Semplicità, transazioni | Se il carico della pipeline rallenta l'app: replica in lettura per l'app |

---

## 8. Cosa rivedere crescendo

1. **Ore di revisione**: è il costo che cresce davvero. Va misurato dal primo giorno (minuti per volantino) e guida le priorità: alias, controlli migliori, secondo parere.
2. **Connettori**: con 200–300 insegne la manutenzione dei download diventa un lavoro fisso. Quando ci sono utenti, accordi con le catene per avere i dati direttamente.
3. **Prezzi normali (non in offerta)**: richiedono una nuova fonte (scontrini degli utenti, v0.3). Il modello `offerte` andrà affiancato da `prezzi_osservati` con la loro affidabilità.
4. **Ricerca**: `pg_trgm` basta per decine di migliaia di prodotti; con il catalogo nazionale e la ricerca con errori di battitura potrebbe servire un motore dedicato.
5. **Offerte sponsorizzate**: tabella separata, sempre etichettate, mai mescolate alla classifica del confronto (vincolo di fiducia del documento di prodotto).
6. **Internazionale**: valute, unità e lingue sono già campi espliciti; il resto (catalogo, connettori, regole legali) va rifatto per paese.

---

## 9. Prossimi passi

| # | Passo | Risultato | Stima |
| --- | --- | --- | --- |
| 1 | Set di prova: 20–30 pagine etichettate di 3–4 catene, confronto Haiku/Sonnet | Numeri reali di qualità e costo; prompt e schema JSON iniziali | 1 settimana |
| 2 | Schema Supabase + dati iniziali (catene, negozi di Napoli, gruppi) | Database pronto, RLS attiva | 2–3 giorni |
| 3 | Pipeline per 2 catene, fino allo stato `controllato` | Righe reali in staging | 1–2 settimane |
| 4 | Pannello di revisione minimo + pubblicazione | Prime offerte pubblicate | 1 settimana |
| 5 | App collegata a Supabase (pacchetto zona, ricerca, segnalazioni) al posto dei dati di esempio | Beta chiusa con 20–50 persone a Napoli | 1 settimana |
| 6 | Estendere a 5–6 catene, misurare qualità e ore di revisione per 4 settimane | Decisione se allargare a tutte le insegne napoletane | 1 mese |

## Domande aperte

- [ ] Come si collega ogni negozio al suo volantino? Per le catene in franchising il volantino cambia per zona o per punto vendita: va verificato catena per catena prima di scrivere i connettori.
- [ ] Il raggio di default (5 km?) e se l'utente sceglie i "suoi" negozi invece del raggio.
- [ ] Serve un account per usare l'app, o basta l'accesso anonimo fino alle notifiche?
- [ ] Le domande aperte del documento di prodotto restano valide (catene di partenza, iOS/Android, prodotto identico o per categoria).
