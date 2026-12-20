# Portare SuperMarkettiamo su iPhone

L'app è già in Expo/React Native: lo stesso codice gira su iOS, Android e web. Non va riscritta.
Quello che manca è l'account Apple, la firma e la pubblicazione. Il build si fa nel cloud con EAS,
quindi **non serve un Mac**.

## Cosa c'è già nel repo

- `mobile/app.json`: `ios.bundleIdentifier = it.supermarkettiamo.app` (cambialo **prima** del primo
  invio ad Apple: dopo non si può più), `ITSAppUsesNonExemptEncryption: false` (niente domanda
  sull'export della crittografia a ogni build), solo iPhone (`supportsTablet: false`).
- Permesso di posizione: il plugin `expo-location` scrive nel progetto iOS il testo
  `NSLocationWhenInUseUsageDescription` (solo "mentre usi l'app", niente posizione in background).
- `mobile/eas.json`: tre profili.
  - `simulatore`: build per il simulatore iOS (serve un Mac solo per aprirlo).
  - `preview`: build installabile sui telefoni registrati (ad hoc), per provarlo tra voi.
  - `production`: build per TestFlight e App Store, numero di build incrementato da solo.

## Passi (una volta)

1. **Apple Developer Program**: iscrizione su developer.apple.com, 99 $/anno. Come persona fisica
   esce il tuo nome sull'App Store; come azienda serve il numero D-U-N-S (gratis, qualche giorno).
2. **Account Expo** (gratis) e CLI: `npm i -g eas-cli`, poi `eas login`.
3. Dalla cartella `mobile/`: `eas init` (collega il progetto all'account Expo, aggiunge il projectId
   in `app.json`).
4. **Variabili Supabase nel cloud** (il file `.env` non viene caricato da EAS):
   ```
   eas env:create --environment preview --name EXPO_PUBLIC_SUPABASE_URL --value https://<ref>.supabase.co --visibility plaintext
   eas env:create --environment preview --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value <anon key> --visibility plaintext
   ```
   e lo stesso con `--environment production`.
5. **Primo build**: `eas build --platform ios --profile preview`. EAS chiede di accedere con l'Apple
   ID e crea da solo certificati e profili. Per installarlo su un iPhone: `eas device:create` prima
   del build, poi apri il link che EAS restituisce.
6. **TestFlight**: `eas build --platform ios --profile production` e poi `eas submit --platform ios`.
   In App Store Connect aggiungi i tester (fino a 10.000, link pubblico possibile).
7. **App Store**: scheda (nome, descrizione, screenshot 6,9" e 6,5"), URL della privacy policy,
   questionario privacy, revisione Apple (di solito 1-3 giorni).

## Questionario privacy di Apple ("etichette nutrizionali")

- **Posizione approssimativa**: sì, usata per "Funzionalità dell'app", non collegata all'identità,
  non usata per tracciamento. Il server riceve solo l'area (coordinate arrotondate a ~100 m) e non
  la salva. La posizione precisa resta sul telefono.
- **Identificativi**: l'id utente anonimo di Supabase (per segnalazioni e risparmio), collegato
  all'utente, non per tracciamento.
- Niente pubblicità né tracciamento: nessuna richiesta App Tracking Transparency.

## Da sapere prima della revisione

- **Accedi con Apple**: se aggiungiamo l'accesso con Google, Apple obbliga ad offrire anche
  "Accedi con Apple" (linea guida 4.8). Con il solo accesso anonimo non serve.
- **Disclaimer e fonti**: il link al volantino originale e il tasto "Segnala errore" aiutano anche
  in revisione (Apple chiede che i dati di terzi abbiano una fonte chiara).
- **Percorso**: il link di Google Maps su iPhone apre l'app Google Maps se c'è, altrimenti Safari.
  Se volete, si può aggiungere la scelta "Apple Mappe".
- **Abbonamento Premium**: su iOS va venduto con l'acquisto in-app di Apple (commissione 15% per chi
  fattura meno di 1 M$/anno con lo Small Business Program), non con un pagamento esterno.
