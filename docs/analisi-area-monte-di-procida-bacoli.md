# Analisi area pilota: Monte di Procida / Bacoli (raggio ~10 km)

Dicembre 2026 · v1 · ricerca fatta il 12/12/2026 · da leggere con `ARCHITETTURA.md`

## In breve

- **Supermercati nel raggio di 10 km dal centro di Monte di Procida: circa 45 punti vendita** censiti su OpenStreetMap, più una ventina di indirizzi in più a Pozzuoli trovati su Tuttocittà (molti sono gli stessi negozi con ragione sociale diversa). Contando anche i piccoli market non mappati, la stima realistica è **55–70 punti vendita**.
- **Entro 3 km** (il bacino "sotto casa" di Monte di Procida e Bacoli) ci sono **11 punti vendita**, quasi tutti di catene con volantino: Crai (3), Despar/Vibian (3), Decò, MD, più alcuni indipendenti.
- **Le insegne principali dell'area sono 12–15**: Conad (con City/Superstore/TS), Decò, Crai, Despar/Vibian, MD, DOK, Sisa, Sole 365, Sigma, Famila, Etè, Ennesi, Ottimo. Discount "nazionali" come Lidl ed Eurospin **non risultano nel raggio** (da ricontrollare: OSM può essere incompleto).
- **Quasi tutte le catene hanno un volantino digitale**, settimanale o quindicinale, e ~60–70 insegne diverse pubblicano volantini per l'area di Pozzuoli sugli aggregatori.
- **Esito: positivo.** L'area è adatta come pilota: densità alta, catene con volantini pubblici sui propri siti, formati gestibili (PDF o sfogliatori). Si parte con il backend.
- **Vincolo legale chiave**: gli aggregatori (DoveConviene, PromoQui, VolantinoFacile, tutti del gruppo ShopFully) **vietano l'uso commerciale e i robot** nei loro termini. **La fonte dei dati devono essere i siti ufficiali delle catene**, mai gli aggregatori.

## 1. Metodo

| Fonte | Uso | Limiti |
| --- | --- | --- |
| OpenStreetMap (Overpass API, `shop=supermarket/discount`, raggio 10 km da 40.798, 14.065) | Elenco e coordinate dei punti vendita | Dati comunitari: mancano indirizzi e alcuni negozi |
| Tuttocittà (Pozzuoli, Bacoli) | Indirizzi e telefoni | Elenchi commerciali, a volte con ragioni sociali al posto dell'insegna |
| PromoQui / DoveConviene (pagine pubbliche, consultate a mano) | Quali insegne pubblicano volantini in zona | Solo per ricognizione: termini d'uso non commerciali (vedi §5) |
| Siti ufficiali delle catene (Crai, MD, Conad, Sole 365) | Formato del volantino, `robots.txt`, API | Verificati a campione; gli altri sono "da verificare" |

Distanze in linea d'aria dal centro di Monte di Procida (40.7975, 14.0495). Le distanze stradali sono più lunghe (Pozzuoli centro ~10–12 km in auto).

## 2. Punti vendita trovati

### Entro 3 km (Monte di Procida, Bacoli, Fusaro, Miseno)

| km | Insegna | Indirizzo | Comune |
| --- | --- | --- | --- |
| 1,0 | Crai Extra (F.lli Scotto) | Via Cappella 581 | Monte di Procida |
| 1,0 | MD | zona Cappella (indirizzo da completare) | Monte di Procida / Bacoli |
| 1,1 | Decò | Via Mercato di Sabato 318 | Bacoli |
| 1,3 | Despar (Vibian) | Viale Olimpico 61 | Bacoli |
| 1,4 | Montemare (indipendente) | — | Monte di Procida |
| 2,0 | Crai | Via Lungolago 58/70 | Bacoli |
| 2,5 | Cuor di Crai | Via Ottaviano Augusto 59 | Bacoli (Fusaro) |
| 2,5 | Despar (Vibian) | Via Miseno 16 | Bacoli |
| 2,5 | Market Illiano (indipendente) | Via Mercato di Sabato 256 | Bacoli |
| 2,6 | Despar (Vibian) | Via Roma 148–150 | Bacoli |
| 2,8 | La Baia dei Sapori (indipendente) | — | Bacoli |

Altri a Monte di Procida e Bacoli segnalati dagli aggregatori o da Tuttocittà: **DOK** (Via Principe di Piemonte 27, Monte di Procida), **Despar** (Via Pedecone 5/bis, Monte di Procida, in apertura), **Ennesi Supermercati** (Via Cappella 238, Bacoli), **Despar/Vibian** (Via Cuma 161 e 208, Bacoli).

### 3–7 km (Cuma, Licola, Arco Felice, Pozzuoli ovest, isola di Procida)

| km | Insegna | Indirizzo | Comune |
| --- | --- | --- | --- |
| 3,8 | Vibian | Via Cuma 119 | Bacoli |
| 4–5,4 | Conad, DOK, Sisa, Ottimo, Italomec | varie | Isola di Procida (raggiungibile solo in traghetto: escludere dal confronto) |
| 5,4 | Decò | Via Virgilio 2 | Pozzuoli |
| 5,7 | MD | zona Licola/Monterusciello | Pozzuoli |
| 6,0 | Sisa | zona Arco Felice | Pozzuoli |
| 6,1 | DOK | Via Domitiana 90 | Pozzuoli |
| 6,3 | MD | zona Arco Felice | Pozzuoli |
| 6,4 | Despar (Vibian) | Via Cuma–Licola | Pozzuoli |
| 6,7 | Decò | Via Giovanni de Fraja 12 | Pozzuoli |
| 6,9–7,0 | Conad (2) | Pozzuoli centro/via Terracciano | Pozzuoli |

### 7–10 km (Pozzuoli centro, Monterusciello, Quarto, Licola nord)

Conad (Corso Umberto I 153/A; TS Conad Via Vecchia San Gennaro 38; Conad Via Monterusciello 31/D; Conad City Via Artiaco 140 e Via Campi Flegrei 3), DOK, Daber (Via Anfiteatro 1), Punto Verde, MD (Via Ottone Rosai e altri 2), Sisa (Via Pagano), Sigma, Briò (Coste d'Agnano), Decò (Via Pio Antonino, Via Luciano 76, Via Pagano), Despar (Via Annecchino 244), Famila (Via Campana 2), Etè (Via Pisciarelli 69), Conad (Via San Nullo, Giugliano). Appena oltre i 10 km: Sole 365 e Decò a Quarto (Via Masullo, Via Campana).

### Conteggio per insegna (raggio 10 km, terraferma)

| Insegna | Punti vendita | Gruppo / centrale |
| --- | --- | --- |
| Conad (tutti i formati) | 8–9 | Conad (PAC 2000A) |
| Decò | 6–7 | Multicedi |
| MD | 6 | MD S.p.A. |
| Despar / Vibian | 6 | Despar (Vibian Group, affiliato) |
| Crai | 3 | Crai Mediterranea / Crai Campania |
| DOK | 3 | Gruppo Megamark |
| Sisa | 2 | Sisa |
| Sigma, Famila, Etè, Ennesi, Sole 365 | 1 ciascuna | varie |
| Indipendenti | 6–8 | — |

## 3. Volantini e siti: dove sono e in che formato

| Insegna | Volantino | Dove (fonte ufficiale) | Formato | Estraibilità |
| --- | --- | --- | --- | --- |
| **Crai** | Sì, per punto vendita, settimanale | `crai.it/negozi-e-volantini/<negozio>` | Sfogliatore + **"Scarica" PDF**; anagrafica negozi via JSON pubblico (`/api/store-locator/all`, ~990 negozi con coordinate e orari) | **Alta**. `robots.txt` permissivo (blocca solo `?_rsc=`). Verificato: Crai Extra Via Cappella 581 ha il volantino "Sconti sotto l'albero" |
| **MD** | Sì, per area, ~2 settimane (es. 1–13 dicembre 2026) | `mdspa.it/volantino` (scelta punto vendita) | Sfogliatore web | **Media-alta**. `robots.txt` permette tutto. Da capire se lo sfogliatore espone il PDF o le immagini |
| **Conad** | Sì, per negozio (molti volantini diversi: City, Superstore, Spazio Conad) | `conad.it/ricerca-negozi` → pagina negozio | Volantino digitale sul sito/app | **Media**. `robots.txt` permette tutto tranne `/excel-volantini.xlsx` (segnale che **non vogliono l'estrazione massiva**: rispettarlo) |
| **Decò** | Sì, settimanale, per zona | PDF ospitati su `volantinopiu.it` (piattaforma usata da Multicedi) | **PDF** | **Alta** (PDF con testo). Da trovare la pagina ufficiale Decò che li linka |
| **Despar / Vibian** | Sì, ~2 settimane | Sito Despar Centro-Sud / pagine Vibian | Sfogliatore o PDF | Da verificare |
| **DOK** | Sì | Sito DOK (Megamark) | Sfogliatore / PDF | Da verificare |
| **Sole 365** | Sì (mensile/quindicinale) | `sole365.it` | Da verificare (nessun link diretto in home) | Da verificare; `robots.txt` permissivo |
| **Sisa, Sigma, Famila, Etè, Ennesi, Ottimo** | Sì (presenti sugli aggregatori) | Siti delle singole cooperative/centrali | PDF o sfogliatore | Da verificare uno per uno |
| **Indipendenti** (Montemare, Illiano, Baia dei Sapori…) | Di solito no, o volantino cartaceo/Facebook | — | Cartaceo / foto social | **Bassa**: fuori dall'MVP; in futuro segnalazioni degli utenti o accordo diretto col negozio |

**Volantini cartacei**: le catene della zona distribuiscono anche il cartaceo, ma è sempre lo stesso contenuto del volantino digitale. Per l'MVP si usa solo il digitale.

**Granularità**: Conad e Crai fanno volantini **per singolo negozio**; MD, Decò e Despar per **zona**. Nel modello dati questo è già previsto con `zone_volantino` (un volantino → più negozi).

## 4. Fattibilità tecnica

- **Copertura MVP proposta per l'area**: Crai, MD, Decò, Conad, Despar/Vibian, DOK. Coprono **~30 dei ~40 punti vendita di catena** nel raggio e **10 degli 11** entro 3 km.
- **Ordine dei connettori** (dal più facile): 1) Crai (PDF + JSON negozi), 2) Decò (PDF), 3) MD, 4) Conad, 5) Despar/Vibian, 6) DOK.
- **Pipeline**: invariata rispetto a `ARCHITETTURA.md` (PDF → pagine → lettura con Claude → controlli → revisione → pubblicazione). Volume stimato per l'area: 6 catene × ~2 volantini/settimana × ~16 pagine ≈ **800 pagine/mese**, costo AI sotto i 5 $/mese.
- **Anagrafica negozi**: si parte da OpenStreetMap (licenza ODbL: va citata la fonte "© OpenStreetMap contributors" e, se si ridistribuisce il database dei negozi, va condiviso con la stessa licenza) integrata con le anagrafiche ufficiali (es. JSON Crai).

## 5. Aspetti legali

> Non è una consulenza legale. Prima del lancio pubblico serve il parere di un avvocato esperto di proprietà intellettuale e commercio.

### 5.1 Cosa dicono i termini d'uso

- **Aggregatori (DoveConviene, PromoQui, VolantinoFacile, Tiendeo, gruppo ShopFully)**: i Termini e Condizioni (legal.shopfully.cloud, art. 2.1 e 2.5) dicono che i servizi sono "esclusivamente per fini personali e non commerciali" e vietano copia, distribuzione e l'uso di "robot", "spider" o processi simili. `robots.txt` di DoveConviene blocca anche `/flyerGibs` e `/flyer_gibs/*`, le pagine prodotto. **Conclusione: niente dati presi dagli aggregatori.** Si possono consultare a mano solo per sapere quali catene sono presenti.
- **Siti delle catene**: il volantino è materiale pubblicitario pensato per essere diffuso. Il rischio legale è più basso, ma va rispettato `robots.txt` (es. Conad blocca `excel-volantini.xlsx`) e vanno letti i termini d'uso di ogni sito prima di scrivere il connettore. Si salva nel registro dei connettori la data in cui sono stati letti.

### 5.2 Diritto d'autore e diritto sui database

- **Prezzi e nomi dei prodotti sono fatti**, non opere protette. Il rischio sta in altro:
  - **Grafica, foto e impaginazione del volantino** sono protette dal diritto d'autore (L. 633/1941). Per questo **l'app non mostra mai immagini del volantino** né foto dei prodotti prese dal volantino.
  - **Diritto *sui generis* sui database** (Direttiva 96/9/CE, artt. 102-bis e 102-ter L. 633/1941): chi ha fatto un investimento rilevante per costruire una banca dati può vietare l'estrazione di parti sostanziali, o l'estrazione sistematica di parti non sostanziali. Un aggregatore che ricopia le offerte di un altro aggregatore è il caso tipico (vedi la causa *Ryanair c. PR Aviation*, CGUE C-30/14, che permette di vietare per contratto l'uso di dati pubblici). Prendere i dati dai **volantini della singola catena**, che è la fonte originale e li pubblica per farli conoscere, è molto meno a rischio.
- **Marchi**: si mostrano solo i nomi delle insegne in testo, **senza loghi**, per identificare il negozio (uso descrittivo, art. 21 CPI).

### 5.3 Responsabilità e tutela del consumatore

- **Disclaimer sempre presente** in ogni risposta dell'API e in ogni schermata con prezzi: le informazioni vengono dai volantini delle catene, possono contenere errori, fa fede solo il volantino o il prezzo esposto in negozio, e SuperMarkettiamo non si assume responsabilità per informazioni errate o non aggiornate. Accettazione esplicita (spunta) al primo avvio, già decisa.
- **Link alla fonte obbligatorio**: ogni offerta ha l'indirizzo del volantino ufficiale da cui è stata letta (vincolo `NOT NULL` nel database).
- **"Segnala errore"** su ogni offerta: la segnalazione va in una coda di verifica; se confermata l'offerta viene nascosta o corretta.
- **Pratiche commerciali** (Codice del Consumo, artt. 20–23): indicare sempre validità, condizioni (es. "solo con carta fedeltà") e non presentare come "prezzo più basso" un'offerta non verificata.
- **Limitazione di responsabilità**: va bene per gli errori in buona fede, ma non copre dolo o colpa grave (art. 1229 c.c.). Per questo servono comunque controlli automatici e revisione umana.
- **Privacy (GDPR)**: posizione non salvata (già in architettura); le segnalazioni sono legate a un utente anonimo, cancellabili.

### 5.4 Strada consigliata a medio termine

Quando ci sono utenti, proporre alle catene locali (Vibian, F.lli Scotto, cooperative Decò) un **accordo per ricevere i volantini o i dati direttamente**: per loro è visibilità gratuita, per noi elimina il rischio legale e la manutenzione dei connettori.

## 6. Decisione e prossimi passi

**Esito positivo: si avvia il backend** (in questo stesso ramo, cartelle `supabase/` e `pipeline/`).

1. Schema Supabase con i requisiti fissi: offerte senza immagini, `url_fonte` obbligatorio, segnalazioni, disclaimer restituito dall'API. ✅ in questo ramo
2. Dati iniziali: le 11 insegne e i negozi entro 10 km di questa analisi. ✅ in questo ramo
3. Connettore Crai (PDF + JSON negozi) come primo esempio reale. Scheletro in questo ramo, download reale da completare
4. Verificare formato e termini d'uso di MD, Decò, Conad, Despar/Vibian, DOK (le righe "da verificare" del §3).
5. Completare gli indirizzi mancanti (MD, Conad Pozzuoli) e confermare l'assenza di Lidl/Eurospin.

## Fonti consultate

- OpenStreetMap, Overpass API (dati © OpenStreetMap contributors, ODbL)
- Tuttocittà: supermercati a [Pozzuoli](https://www.tuttocitta.it/supermercati-e-centri-commerciali/pozzuoli) e [Bacoli](https://www.tuttocitta.it/supermercati-e-centri-commerciali/bacoli)
- PromoQui: [Monte di Procida](https://www.promoqui.it/monte-di-procida/offerte/iper-supermercati), [Ennesi Bacoli](https://www.promoqui.it/bacoli/negozi/ennesi-supermercati), [Crai Bacoli](https://www.promoqui.it/bacoli/negozi/crai)
- DoveConviene: [supermercati Pozzuoli](https://www.doveconviene.it/pozzuoli/iper-e-super), [robots.txt](https://www.doveconviene.it/robots.txt), [Termini e condizioni ShopFully](https://legal.shopfully.cloud/it-it/terms-and-conditions.html)
- Siti ufficiali: [Crai negozi e volantini](https://crai.it/negozi-e-volantini), [MD volantino](https://www.mdspa.it/volantino), [Conad ricerca negozi](https://www.conad.it/ricerca-negozi), [Sole 365](https://www.sole365.it)
