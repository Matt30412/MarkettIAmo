# Backend Supabase

Schema, regole di accesso e funzioni dell'API (vedi `ARCHITETTURA.md` §3–4).

| File | Cosa contiene |
| --- | --- |
| `migrations/20261212000000_schema_iniziale.sql` | Tabelle, RLS, permessi, RPC `segnala_errore`, `risolvi_segnalazione`, disclaimer |
| `migrations/20261214000000_partner_api_e_admin.sql` | API partner, `registra_invii_partner` (invio transazionale), verifica identità, code di revisione del pannello admin |
| `migrations/20261219000000_spese_e_risparmio.sql` | `offerta_valida_in_negozio` (anche: niente offerte solo con carta fedeltà), spese registrate, `prezzo_riferimento`, `registra_spesa`, `riepilogo_risparmio` (contatore "hai risparmiato X €") |
| `migrations/20261221000000_geolocalizzazione_tragitto.sql` | Area esatta dall'app: `pacchetto_zona` (raggio) e `pacchetto_tragitto` (corridoio lungo il tragitto, fino a 100 km), coordinate validate |
| `seed.sql` | Insegne e 28 negozi dell'area pilota Monte di Procida / Bacoli |
| `tests/esegui_test.sh` | Avvia un Postgres temporaneo con PostGIS e verifica i requisiti fissi |

## Requisiti fissi, garantiti dal database

1. **Niente immagini nelle offerte**: nessuna colonna immagine nelle tabelle pubblicate (c'è un test che lo controlla). Le pagine del volantino stanno solo nello Storage privato.
2. **Link alla fonte sempre presente**: `offerte.url_fonte` è `NOT NULL` e deve iniziare con `https://`.
3. **Segnala errore**: `segnala_errore(offerta_id, motivo, nota, prezzo_visto)` crea la segnalazione (max 20 al giorno per utente, una aperta per offerta). L'amministratore la vede in `coda_segnalazioni` e la chiude con `risolvi_segnalazione(id, 'confermata' | 'respinta' | 'in_verifica', nota)`. Se confermata, l'offerta sparisce dall'app finché non viene corretta.
4. **Disclaimer**: `pacchetto_zona` restituisce sempre `disclaimer` (testo versionato in `testi_legali`). L'accettazione al primo avvio si registra in `accettazioni_disclaimer`.

## Regole per chi scrive migrazioni

- **Permessi**: le funzioni nuove non sono eseguibili da nessuno tranne `service_role`. Ogni `grant` va aggiunto anche all'elenco in `tests/test_permessi.sql`, altrimenti il test fallisce.
- **Estensioni**: PostGIS sta nello schema `extensions`. Le funzioni che lo usano hanno `set search_path = public, extensions`.
- **Date**: "oggi" è `oggi()` (giorno italiano), non `current_date` (UTC).

## Uso

```bash
# Test in locale (serve PostgreSQL 16 con PostGIS; non come utente root)
supabase/tests/esegui_test.sh

# Su Supabase (con la CLI)
supabase db push          # applica le migrazioni
psql "$DATABASE_URL" -f supabase/seed.sql
```

Esempio di chiamata dall'app:

```ts
const { data } = await supabase.rpc('pacchetto_zona', { lat: 40.7975, lng: 14.0495, raggio_km: 10 });
// Sul tragitto (es. lavoro → casa): i negozi con al massimo 3 km di strada in più
await supabase.rpc('pacchetto_tragitto', {
  lat_partenza: 40.827, lng_partenza: 14.194, lat_arrivo: 40.798, lng_arrivo: 14.05, deviazione_km: 3,
});
// data.disclaimer.testo, data.offerte[i].url_fonte, data.offerte[i].segnala_errore
await supabase.rpc('segnala_errore', { p_offerta_id: 123, p_motivo: 'prezzo', p_nota: 'In negozio 0,99 €' });
// "Ho fatto la spesa qui": il server ricalcola totale e risparmio dalle offerte pubblicate
await supabase.rpc('registra_spesa', {
  p_negozio_id: 2, p_righe: [{ offerta_id: 123, confezioni: 2 }], p_id_client: 's_abc',
});
const { data: mese } = await supabase.rpc('riepilogo_risparmio'); // { risparmio, totale, spese, risparmio_totale }
```
