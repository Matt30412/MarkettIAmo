# SuperMarkettiamo — Pannello Amministrativo

Pannello web React + Vite + TypeScript per gestire l'intero ciclo di verifica e pubblicazione delle offerte:

- **Dashboard**: stato code aperte, volantini in lavorazione e tabella comparativa dei modelli AI (`Qwen2.5-VL`, `GLM-4.5V`, `DeepSeek-VL2`, `MinerU`).
- **Revisione Righe**: coda `coda_revisione_righe` (`da_rivedere` / `da_controllare`), anteprima pagina da Storage privato `volantini` tramite `createSignedUrl(..., 300)` con overlay `riquadro`, pillole esito `controlli`, diff `verifica_secondaria` tra due modelli, abbinamento al catalogo `prodotti`, salvataggio opzionale alias catena (`approva_riga_estratta`) o scarto (`scarta_riga_estratta`).
- **Segnalazioni**: gestione `coda_segnalazioni` ("Segnala errore") con link alla fonte ufficiale, confronto prezzo segnalato (`prezzo_visto`) ed esito tramite `risolvi_segnalazione`.
- **Partner Supermercati**:
  1. **Partner & Verifica Identità**: verifica P.IVA, PEC, sito, `codice_verifica`, approvazione negozi (`partner_negozi`) tramite `verifica_partner`.
  2. **Chiavi API**: generazione browser-side (`smk_live_` + 32 byte random hex) con hash SHA-256 via Web Crypto (`registra_chiave_api_partner`), copia una tantum e revoca (`revoca_chiave_api_partner`).
  3. **Coda Invii Partner**: revisione `coda_invii_partner` con associazione `prodotto_id` e pubblicazione/rifiuto (`approva_invio_partner`, `rifiuta_invio_partner`).

## Requisiti

- Node.js >= 20
- npm >= 10

## Avvio locale

```bash
cd admin
npm install
cp .env.example .env
# Compila VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY (opzionale: senza .env parte la Modalità Demo)
npm run dev
```

## Verifica tipi e build

```bash
npx tsc --noEmit
npm run build
```

## Autenticazione Admin

Su Supabase, l'accesso al pannello richiede un utente con ruolo `admin` in `app_metadata`:

```json
{
  "role": "admin"
}
```
