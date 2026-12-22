# API Partner SuperMarkettiamo

Guida tecnica all'integrazione diretta per supermercati e punti vendita partner tramite Supabase Edge Function `partner-offerte`.

Base URL di produzione (sostituire `<PROJECT_REF>` con il riferimento del progetto Supabase):

```text
https://<PROJECT_REF>.supabase.co/functions/v1/partner-offerte
```

---

## 1. Flusso di onboarding e verifica dell'identità

Prima di poter inviare offerte, ogni supermercato deve superare la verifica dell'identità e della titolarità dei punti vendita:

1. **Richiesta di accesso (`POST /richiesta`)**
   Il partner invia ragione sociale, Partita IVA italiana (11 cifre valide secondo la cifra di controllo standard), email aziendale, almeno un `negozio_id` da associare e, opzionalmente, PEC, sito web (`https://`), telefono e `catena_id`.
   La richiesta viene registrata in stato `in_attesa` e restituisce un codice univoco di verifica (`SMK-VERIFY-...`).

2. **Verifica identità da parte del team SuperMarkettiamo**
   Un amministratore verifica che il richiedente rappresenti realmente i punti vendita indicati mediante uno o più canali previsti dal sistema:
   - **PEC** (`pec`): riscontro dal domicilio digitale aziendale citando il codice `SMK-VERIFY-...`;
   - **Dominio DNS** (`dominio_dns`): record TXT o verifica sul dominio del `sito_web` ufficiale;
   - **Chiamata al punto vendita** (`chiamata_negozio`): contatto telefonico diretto sul numero pubblico del negozio con conferma del codice `SMK-VERIFY-...`;
   - **Visura camerale** (`visura_camerale`) o **contratto firmato** (`contratto_firmato`).

3. **Approvazione negozi e livello di fiducia**
   Quando la verifica va a buon fine, lo stato passa a `verificato` e vengono approvati i singoli punti vendita richiesti (`partner_negozi.approvato = true`).
   L'amministratore assegna uno di due livelli di fiducia:
   - `revisione_obbligatoria` (default iniziale): ogni offerta inviata entra in coda di revisione (`stato = "in_attesa"`) prima di comparire nell'app.
   - `pubblicazione_diretta`: le offerte che includono un `prodotto_id` valido del catalogo e superano tutti i controlli automatici vengono pubblicate immediatamente in `public.offerte` con `origine = 'partner_api'`.

4. **Emissione chiave API**
   L'amministratore genera una chiave API scoped per il partner.

---

## 2. Formato delle chiavi API e sicurezza

- **Formato**: la chiave inizia sempre con il prefisso `smk_` (es. `smk_live_8f3a...`).
- **Trasmissione**: inviare sempre nell'header HTTP:
  ```http
  Authorization: Bearer smk_live_...
  ```
- **Conservazione**: la chiave in chiaro viene mostrata una sola volta al momento dell'emissione; il database memorizza esclusivamente l'hash **SHA-256 esadecimale** (`chiavi_api_partner.hash_chiave`) e la verifica avviene tramite RPC riservata `autentica_chiave_partner`.
- **Isolamento sui negozi**: ogni chiave può operare solo sui `negozi_autorizzati` approvati per quel partner. Qualsiasi invio riferito a un `negozio_id` non autorizzato viene bloccato con errore `FORBIDDEN_STORE`.
- **Divieto immagini**: per scelta architetturale di SuperMarkettiamo, le offerte pubblicate non contengono immagini. Qualunque payload JSON o CSV contenente campi immagine (`immagine`, `image`, `foto`, `logo`, `img`, `thumb`, `image_url`, `immagine_url`) viene rifiutato con `IMAGE_FIELDS_FORBIDDEN`.
- **Link alla fonte obbligatorio**: ogni offerta deve includere `url_fonte` valido con schema `https://`.

---

## 3. Endpoint disponibili

### 3.1 `POST /richiesta` (pubblico, nessuna chiave API)

Registra una nuova richiesta di accesso partner.

**Campi JSON:**
| Campo | Tipo | Obbligatorio | Note |
| --- | --- | --- | --- |
| `ragione_sociale` | string | Sì | Denominazione aziendale |
| `partita_iva` | string | Sì | 11 cifre numeriche con cifra di controllo valida |
| `email_aziendale` | string | Sì | Email valida di contatto |
| `negozi_ids` | number[] | Sì | Array non vuoto di ID negozio esistenti (interi positivi) |
| `pec` | string \| null | No | Indirizzo PEC valido |
| `sito_web` | string \| null | No | URL ufficiale `https://...` |
| `telefono` | string \| null | No | Recapito telefonico |
| `catena_id` | string \| null | No | Slug insegna (es. `conad`, `crai`) |

**Esempio `curl`:**

```bash
curl -sS -X POST "https://<PROJECT_REF>.supabase.co/functions/v1/partner-offerte/richiesta" \
  -H "Content-Type: application/json" \
  -d '{
    "ragione_sociale": "Supermercato Flegreo Srl",
    "partita_iva": "01654010345",
    "email_aziendale": "direzione@flegreosrl.it",
    "pec": "flegreosrl@pec.it",
    "sito_web": "https://flegreosrl.it",
    "telefono": "+39 081 5550101",
    "catena_id": "crai",
    "negozi_ids": [5, 8]
  }'
```

**Risposta `201 Created`:**

```json
{
  "partner_id": 12,
  "stato": "in_attesa",
  "codice_verifica": "SMK-VERIFY-4A9F1C2B8E07",
  "messaggio": "Richiesta registrata. Il team SuperMarkettiamo verificherà P.IVA, PEC/dominio e titolarità dei punti vendita."
}
```

---

### 3.2 `GET /negozi` (autenticato)

Restituisce l'elenco dei punti vendita approvati su cui la chiave API è autorizzata a inviare offerte.

**Esempio `curl`:**

```bash
curl -sS "https://<PROJECT_REF>.supabase.co/functions/v1/partner-offerte/negozi" \
  -H "Authorization: Bearer smk_live_LA_TUA_CHIAVE"
```

**Risposta `200 OK`:**

```json
{
  "partner_id": 12,
  "ragione_sociale": "Supermercato Flegreo Srl",
  "livello_fiducia": "revisione_obbligatoria",
  "negozi": [
    {
      "id": 5,
      "catena_id": "crai",
      "zona_volantino_id": 2,
      "nome": "Crai Via Roma",
      "indirizzo": "Via Roma 44",
      "comune": "Bacoli",
      "attivo": true
    }
  ]
}
```

---

### 3.3 `GET /offerte` (autenticato)

Restituisce gli ultimi 100 invii effettuati dal partner (`public.invii_partner`), ordinati dal più recente, con il relativo stato (`in_attesa`, `approvata`, `pubblicata`, `rifiutata`), l'eventuale `offerta_id` pubblicata e i `controlli` calcolati.

**Esempio `curl`:**

```bash
curl -sS "https://<PROJECT_REF>.supabase.co/functions/v1/partner-offerte/offerte" \
  -H "Authorization: Bearer smk_live_LA_TUA_CHIAVE"
```

---

### 3.4 `POST /offerte` (autenticato)

Invia una singola offerta o un batch fino a **500 offerte** per richiesta, in **JSON** (`application/json`) oppure **CSV** (`text/csv`).

#### Campi dell'offerta

| Campo | Tipo | Obbligatorio | Vincoli e note |
| --- | --- | --- | --- |
| `negozio_id` | integer | Sì | Deve appartenere ai `negozi_autorizzati` del partner |
| `descrizione` | string | Sì | Testo mostrato in app (non vuoto) |
| `prezzo` | number | Sì | Numero `> 0`, massimo 2 decimali (in CSV ammessa la virgola italiana es. `"1,29"`) |
| `valida_dal` | string | Sì | Data ISO `YYYY-MM-DD` |
| `valida_al` | string | Sì | Data ISO `YYYY-MM-DD` (`>= valida_dal`) |
| `url_fonte` | string | Sì | URL pubblico ufficiale `https://...` |
| `prodotto_id` | integer \| null | No | ID catalogo SuperMarkettiamo; necessario per pubblicazione diretta |
| `prezzo_prima` | number \| null | No | Prezzo barrato; se presente deve essere `> prezzo` |
| `solo_con_carta` | boolean | No | Default `false` (in CSV accetta `true`/`false`, `1`/`0`, `si`/`no`) |
| `marca` | string \| null | No | Marca del prodotto |
| `formato` | string \| null | No | Formato confezione (es. `500 g`, `6 x 1,5 l`) |
| `ean` | string \| null | No | Codice a barre EAN |
| `condizioni` | string \| null | No | Eventuali limiti (es. `Max 3 pezzi`) |

#### Controlli automatici (`controlli`)

Per ogni offerta valida vengono calcolati:
- `prezzo_plausibile`: `true` se `0.05 <= prezzo <= 500`, altrimenti `false`.
- `sconto_plausibile`: `null` se `prezzo_prima` assente; altrimenti `true` se lo sconto è compreso tra `5%` e `70%` inclusi.
- `date_valide`: `true` se la durata tra `valida_dal` e `valida_al` non supera `60` giorni.

Se il partner ha `livello_fiducia = "pubblicazione_diretta"`, la riga specifica un `prodotto_id` esistente in catalogo e nessun controllo è `false`, l'offerta viene pubblicata subito in `public.offerte` (`origine = 'partner_api'`, `volantino_id = null`), viene registrata una riga in `public.pubblicazioni` e l'invio passa a `stato = "pubblicata"`. In tutti gli altri casi l'invio resta in `stato = "in_attesa"` per la revisione admin.

#### Ritentativi

Ogni richiesta è registrata per intero o per niente. Se la risposta non arriva (rete, timeout, `500`) si può rimandare **la stessa richiesta**: le offerte identiche già ricevute non vengono duplicate e tornano con `"gia_ricevuta": true` e lo stato attuale.

#### Esempio `curl` — JSON (singola offerta o batch `{ "offerte": [...] }`)

```bash
curl -sS -X POST "https://<PROJECT_REF>.supabase.co/functions/v1/partner-offerte/offerte" \
  -H "Authorization: Bearer smk_live_LA_TUA_CHIAVE" \
  -H "Content-Type: application/json" \
  -d '{
    "offerte": [
      {
        "negozio_id": 5,
        "prodotto_id": 42,
        "descrizione": "Barilla Spaghetti n.5 500 g",
        "marca": "Barilla",
        "formato": "500 g",
        "ean": "8076800195057",
        "prezzo": 0.79,
        "prezzo_prima": 1.29,
        "solo_con_carta": false,
        "condizioni": "Max 4 confezioni",
        "valida_dal": "2026-12-14",
        "valida_al": "2026-12-21",
        "url_fonte": "https://flegreosrl.it/offerte-settimana"
      }
    ]
  }'
```

#### Esempio `curl` — CSV (`;` o `,`, anche con decimali italiani)

Intestazioni supportate:
`negozio_id,descrizione,marca,formato,ean,prezzo,prezzo_prima,solo_con_carta,condizioni,valida_dal,valida_al,url_fonte,prodotto_id`

```bash
curl -sS -X POST "https://<PROJECT_REF>.supabase.co/functions/v1/partner-offerte/offerte" \
  -H "Authorization: Bearer smk_live_LA_TUA_CHIAVE" \
  -H "Content-Type: text/csv; charset=utf-8" \
  --data-binary $'negozio_id;descrizione;marca;formato;ean;prezzo;prezzo_prima;solo_con_carta;condizioni;valida_dal;valida_al;url_fonte;prodotto_id\n5;Passata Mutti 700 g;Mutti;700 g;8005110000201;1,29;1,99;no;;2026-12-14;2026-12-21;https://flegreosrl.it/offerte;15\n'
```

#### Risposta riepilogo (`201 Created` se almeno una riga accettata)

```json
{
  "accettate": 1,
  "pubblicate_direttamente": 0,
  "in_revisione": 1,
  "scartate": 0,
  "dettagli": [
    {
      "riga": 1,
      "stato": "in_attesa",
      "invio_id": 104,
      "negozio_id": 5,
      "controlli": {
        "prezzo_plausibile": true,
        "sconto_plausibile": true,
        "date_valide": true
      },
      "motivo_revisione": "livello_fiducia_revisione_obbligatoria"
    }
  ]
}
```

Se `accettate === 0`, l'endpoint restituisce comunque lo stesso JSON riepilogativo con stato HTTP `403` (se tutte le righe sono state respinte per `FORBIDDEN_STORE`) oppure `422` (per errori di validazione/campi immagine).

---

## 4. Codici di errore

| HTTP | Codice (`errore` / `codice`) | Significato |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | Campi obbligatori mancanti o formato non valido |
| `400` | `INVALID_JSON` | Corpo JSON sintatticamente non valido |
| `400` | `INVALID_CSV` | CSV malformato (virgolette non chiuse o numero colonne errato) |
| `400` | `EMPTY_BATCH` | Nessuna offerta presente nel payload |
| `400` | `BATCH_TOO_LARGE` | Superato il limite massimo di 500 offerte per invio |
| `400` | `INVALID_REFERENCE` | `catena_id` non corrisponde a un'insegna conosciuta |
| `413` | `PAYLOAD_TOO_LARGE` | Corpo della richiesta oltre 2 MB |
| `401` | `UNAUTHORIZED` | Header `Authorization: Bearer smk_...` assente, chiave revocata/scaduta o partner non verificato |
| `403` | `FORBIDDEN_STORE` | `negozio_id` non presente tra i punti vendita autorizzati per la chiave |
| `404` | `STORE_NOT_FOUND` | Uno o più `negozi_ids` indicati in `/richiesta` non esistono |
| `404` | `NOT_FOUND` | Endpoint non riconosciuto |
| `405` | `METHOD_NOT_ALLOWED` | Metodo HTTP non consentito per la rotta |
| `409` | `DUPLICATE_PARTITA_IVA` | Partita IVA già registrata su `partner_supermercati` |
| `415` | `UNSUPPORTED_MEDIA_TYPE` | `Content-Type` diverso da `application/json` o `text/csv` |
| `422` | `IMAGE_FIELDS_FORBIDDEN` | Presente un campo immagine vietato (`immagine`, `image`, `foto`, `logo`, `img`, `thumb`, `image_url`, `immagine_url`) |
| `422` | `PRODUCT_NOT_FOUND` | `prodotto_id` indicato non esistente nel catalogo |
| `500` | `CONFIG_ERROR` / `INTERNAL_ERROR` | Errore di configurazione o interno: riprovare più tardi (i dettagli restano nei log) |
