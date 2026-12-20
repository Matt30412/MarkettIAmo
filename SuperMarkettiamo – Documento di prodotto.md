# SuperMarkettiamo – Documento di prodotto

Dec 6, 2026 · @Matteo

## Sintesi

SuperMarkettiamo dice a chi fa la spesa dove comprare i propri prodotti abituali al prezzo più basso, tra i supermercati vicini, usando le offerte dei volantini.

- **Problema:** le offerte sono sparse in decine di volantini PDF diversi; confrontarle a mano richiede tempo.
- **Utente target (ipotesi):** famiglie e studenti attenti al budget, che fanno la spesa 1-2 volte a settimana e hanno 3-6 supermercati raggiungibili.
- **Promessa:** "Dimmi cosa compri di solito, ti dico dove e quanto risparmi questa settimana."
- **Differenza rispetto alle app di volantini:** non mostrare volantini da sfogliare, ma confrontare il **singolo prodotto** e la **lista della spesa** tra negozi, con percorso consigliato.

## Decisioni del 19 dicembre 2026

Approvate da Matteo e già implementate (vedi `ARCHITETTURA.md` §5.5 e §5.5-bis):

1. **Vendiamo un risparmio, non un'app di volantini.** La home mostra "A dicembre hai risparmiato X €". Il risparmio si conta quando l'utente tocca "Ho fatto la spesa qui": per ogni prodotto comprato in offerta è la differenza tra il prezzo di riferimento (prezzo barrato del volantino, altrimenti prezzo pieno medio della zona) e il prezzo pagato, mai negativa. Il server ricalcola le cifre, così il contatore è credibile.
2. **La lista della spesa è al centro.** Per ogni negozio vicino l'app mostra quanto spendi per tutta la lista e, quando conviene davvero, la combinazione di due negozi ("da Decò 41 €, da MD 36 €, dividendo tra i due 33 €"). Il calcolo considera la strada (circa 0,25 € per km) e propone lo split solo se fa risparmiare almeno 2 € viaggio incluso. I prodotti che un negozio non ha in offerta entrano nel totale con un prezzo stimato, segnato come tale, così i totali sono confrontabili.
3. **Conquistare una zona prima di allargarsi.** Obiettivo: coprire il 100% dei negozi di Monte di Procida, Bacoli e Pozzuoli prima di passare ad altre città. C'è un connettore per ognuna delle 12 insegne della zona, con lo stato della fonte ufficiale in `docs/connettori-area-pilota.md`.

Non approvate per ora: raccolta di scontrini via foto in cambio di punti; ricavi da dati anonimi, offerte sponsorizzate e cashback.

## MVP e funzionalità future

L'MVP proposto parte da Napoli con 5-6 catene grandi, per poi coprire tutte le insegne napoletane (vedi Piano di espansione), e risponde a una domanda: "dove conviene comprare questa settimana i miei prodotti?". Tutto il resto arriva dopo aver verificato che i dati dei volantini si possono raccogliere in modo affidabile.

| Versione | Funzionalità | Perché qui |
| --- | --- | --- |
| **MVP (v0.1)** | Home con le offerte della settimana vicino a te e il contatore del risparmio del mese, ricerca prodotto con prezzo per negozio, lista "prodotti abituali" con il totale per ogni negozio vicino e la miglior divisione tra 2 negozi, link alla mappa (Google/Apple Maps) | È il cuore dell'idea e mette alla prova la raccolta dati |
| **v0.2** | Percorso a 3-4 tappe, notifiche quando un prodotto abituale va in offerta | Richiede dati stabili e la lista sincronizzata sul server |
| **v0.3** | Carte fedeltà e buoni salvati con foto, offerte "solo con carta" calcolate nel confronto | Le offerte con carta sono molto diffuse nei volantini italiani (ipotesi da verificare) |
| **Premium** | Ricette costruite sulle offerte della settimana, piano pasti, lista spesa generata dalla ricetta | Monetizzazione: abbonamento |

Scelte importanti per l'MVP:

- **Solo prezzi in offerta.** I volantini contengono le promozioni, non il prezzo normale di scaffale. L'app potrà dire "qui è in offerta a X", non sempre "qui costa meno in assoluto". Va detto chiaramente all'utente.
- **Prodotto "equivalente".** Serve decidere se confrontare lo stesso articolo (Barilla Spaghetti n.5 500 g) o la categoria (pasta 500 g, prezzo al kg). Proposta: entrambi, con prezzo al kg/litro come base.
- **Percorso semplice all'inizio.** Nell'MVP l'app indica il negozio migliore o la coppia di negozi migliore e apre la navigazione per ogni tappa; i giri con più di due tappe sono nella v0.2.

## Come ottenere i prezzi dei volantini

Non esiste un'API pubblica italiana con i prezzi dei volantini dei supermercati. La strada più realistica è leggere i volantini PDF pubblicati dalle catene con un modello AI che estrae prodotto, formato, prezzo e date, più un controllo manuale nelle prime settimane.

| Fonte | Come funziona | Pro | Contro |
| --- | --- | --- | --- |
| **Volantini PDF/sito delle catene** | Scaricare ogni settimana il volantino per zona e farlo leggere da un modello AI con visione (pagina → righe prodotto) | Dato "ufficiale", gratis | Formati diversi, volantini per regione/negozio, errori di lettura, aspetti legali (sezione dopo) |
| **Accordi con le catene o con chi aggrega** | Feed dati forniti dalle catene o licenza da un aggregatore | Dati puliti e legali | Difficile per una startup agli inizi; ShopFully è un concorrente |
| **Crowdsourcing degli utenti** | Foto di scontrini e cartellini di scaffale, letti con AI | Dà anche i prezzi normali, non solo le offerte | Serve una base utenti; dati sparsi all'inizio |
| **[Open Prices](https://openfoodfacts.github.io/open-prices) (Open Food Facts)** | Database aperto di prezzi raccolti da volontari, con API REST | Gratuito, aperto | Copertura italiana probabilmente scarsa (non verificata) |
| **Catalogo prodotti [Open Food Facts](https://openfoodfacts.github.io/open-prices/topics/open-food-facts-product-data/)** | Codici a barre, nomi, formati, foto | Aiuta a riconoscere lo stesso prodotto tra catene | Non contiene prezzi di volantino |
| **Siti di spesa online delle catene** | Prezzi pubblicati sugli e-commerce | Prezzo normale, non solo offerta | Spesso diverso dal prezzo in negozio; scraping a rischio legale |

Proposta per l'MVP: volantini PDF di 4-6 catene in una città, estrazione con AI, revisione manuale veloce da un piccolo pannello di amministrazione, collegamento ai codici a barre di Open Food Facts quando possibile. Il crowdsourcing (scontrini) arriva dopo, insieme ai buoni.

*Stima da verificare:* un volantino medio ha 15-40 pagine e 150-400 prodotti; con 6 catene sono circa 1.000-2.500 righe a settimana per zona. L'estrazione AI costa pochi euro a settimana, il collo di bottiglia è il controllo qualità.

## Aspetti legali

Leggere i prezzi dai volantini pubblici è una zona grigia ma difendibile, se si prendono solo i dati (prezzi) e non si ripubblicano le immagini del volantino. Prima del lancio pubblico serve un parere di un avvocato esperto di IP e privacy. Questa sezione non è un parere legale.

- **Diritto sulle banche dati.** In Italia le banche dati non creative sono protette da un diritto "sui generis" (art. 102-bis e seguenti della legge sul diritto d'autore, direttiva 96/9/CE). È vietato estrarre o riutilizzare una parte sostanziale, o estrarre in modo sistematico parti piccole se danneggia il titolare ([Portolano Cavallo](https://portolano.it/newsletter/portolano-cavallo-inform-digital-ip/screen-scraping-to-what-extent-is-it-lawful)).
- **Un precedente favorevole.** Nel caso Trenitalia contro l'app Trenìtt, il Tribunale di Roma (5 settembre 2019) ha ritenuto lecito, in via cautelare, l'uso dei dati di Trenitalia da parte di un'app che li mostrava su richiesta dell'utente ([stessa fonte](https://portolano.it/newsletter/portolano-cavallo-inform-digital-ip/screen-scraping-to-what-extent-is-it-lawful)). È un caso diverso, non una garanzia.
- **Immagini e marchi.** Le foto e la grafica del volantino sono protette. L'app deve mostrare testo e prezzo estratti, ed eventualmente un link al volantino originale, non le pagine copiate. Per i loghi delle catene meglio usare solo il nome.
- **Termini d'uso dei siti.** Alcuni siti vietano il download automatico. Vanno letti catena per catena.
- **Prezzi sbagliati.** Mostrare un prezzo errato può creare problemi con utenti e catene (ipotesi). Servono data di validità visibile, link alla fonte e un pulsante "segnala errore".
- **Privacy (GDPR).** Posizione, abitudini di spesa, foto di carte fedeltà e buoni sono dati personali. Servono informativa, consenso per la posizione, dati sulle carte cifrati e cancellabili. Salvare la foto della carta è lecito per uso personale dell'utente; usarla per altro no.

## Concorrenti

Il mercato dei volantini digitali in Italia è dominato da un solo gruppo, ShopFully, che possiede DoveConviene, PromoQui, VolantinoFacile e Tiendeo e lavora con centinaia di catene ([Forbes, 2022](https://forbes.it/2022/10/14/shopfully-tech-company-shopping-online-offline); [StartupItalia, 2020](https://startupitalia.eu/130277-20200519-shopfully-acquisisce-promoqui-volantinofacile)). Queste app mostrano volantini da sfogliare; non confrontano la lista della spesa tra negozi. Lo spazio libero è proprio il confronto per prodotto e per lista.

| App | Cosa fa | Confronta prodotti tra negozi? |
| --- | --- | --- |
| [DoveConviene](https://apps.apple.com/it/app/doveconviene-volantini-offerte/id446366839), PromoQui, VolantinoFacile (ShopFully) | Volantini e offerte vicino a te, mappa negozi; circa 30 milioni di utenti in Italia nel 2021 ([EconomyUp](https://www.economyup.it/retail/drive-to-store-levoluzione-del-volantino-digitale-nella-storia-di-shopfully-ex-doveconviene/)) | No, solo ricerca nei volantini |
| [Superbuono](https://apps.apple.com/it/app/superbuono/id6470840922) | Lista spesa + posizione, mostra opzioni tra supermercati in base al budget | Sì, ma app piccola (9 valutazioni su App Store) |
| Risparmio Super | Confronto prezzi di singoli prodotti su oltre 16.000 punti vendita, più volantini ([Fastweb](https://www.fastweb.it/web-e-digital/le-migliori-app-per-confrontare-i-prezzi-e-risparmiare-con-la-spesa)) | Sì; fonte dati non dichiarata |
| Spesa Intelligente Comparatore | Scansione codice a barre e prezzo nei negozi vicini ([Fastweb](https://www.fastweb.it/web-e-digital/le-migliori-app-per-confrontare-i-prezzi-e-risparmiare-con-la-spesa)) | Sì, per singolo prodotto |
| Pazzi per le offerte | Coupon, cashback con foto scontrino, confronto prodotti vicini ([Fastweb](https://www.fastweb.it/web-e-digital/le-migliori-app-per-confrontare-i-prezzi-e-risparmiare-con-la-spesa)) | In parte |

Possibile differenziazione di SuperMarkettiamo: (1) la lista dei prodotti abituali al centro, non il volantino; (2) il calcolo "risparmi X € se vai qui" con percorso; (3) carte fedeltà e buoni nel confronto; (4) ricette sulle offerte. Il rischio è che ShopFully aggiunga le stesse funzioni, avendo già i dati.

*Da verificare:* non ho provato queste app di persona; quanto bene funzionino oggi è da controllare scaricandole.

## Stack tecnico suggerito

Proposta: app in React Native (Expo) per iOS e Android con un solo codice, backend su Supabase (Postgres con PostGIS), e una pipeline settimanale in Python che legge i volantini con un modello AI. È una scelta pensata per una persona o un piccolo team, con costi bassi all'inizio.

| Parte | Scelta proposta | Alternativa |
| --- | --- | --- |
| App mobile | React Native + Expo | Flutter |
| Backend, database, login | Supabase (Postgres + PostGIS per "negozi vicino a me", auth, storage foto) | Firebase |
| Lettura volantini | Script Python settimanale + modello AI con visione (es. Claude Haiku 5.5 per il volume, Sonnet 5.5 per le pagine difficili) | OCR classico + regole (più fragile) |
| Catalogo prodotti | Open Food Facts (codici a barre, formati) + tabella interna di prodotti "equivalenti" | Solo tabella interna |
| Mappe e percorsi | Google Maps / Apple Maps per aprire la navigazione; Google Routes API o OpenRouteService per i tempi tra negozi | Mapbox |
| Pannello admin | Pagina web semplice per correggere le estrazioni | Retool |

Flusso dei dati ogni settimana:

1. Scaricare i volantini nuovi di ogni catena e zona.
2. Il modello AI legge ogni pagina e restituisce righe: prodotto, marca, formato, prezzo, prezzo al kg, "con carta", date di validità.
3. Abbinare ogni riga a un prodotto del catalogo (codice a barre o prodotto equivalente).
4. Revisione manuale delle righe incerte nel pannello admin.
5. Pubblicare nel database; l'app calcola il negozio più conveniente per la lista dell'utente.

Il percorso a più tappe (v0.2) con 2-4 negozi si risolve provando tutte le combinazioni: sono poche, non serve un algoritmo complesso. Il punteggio è "euro risparmiati meno costo del giro (tempo e carburante)".

## Monetizzazione

Proposta: partire con abbonamento Premium e pubblicità leggera nella versione gratuita; offerte sponsorizzate dalle catene e dati aggregati solo quando ci sono decine di migliaia di utenti. Tutte le cifre qui sotto sono **stime ipotetiche** per ragionare sugli ordini di grandezza, non dati di mercato.

| Fonte di ricavo | Come funziona | Quando | Ricavo per utente (ipotesi) |
| --- | --- | --- | --- |
| **Premium** | 2,49 €/mese o \~20 €/anno: ricette sulle offerte, lista ottimizzata, percorso a più tappe, avvisi, niente pubblicità | Dalla v0.2 | 2-5% degli utenti attivi paga |
| **Pubblicità nella versione gratuita** | Banner o annunci nativi (es. AdMob), mai sopra i risultati del confronto | Da subito, poca | 0,5-2 € per utente attivo all'anno |
| **Offerte sponsorizzate** | Catene o marchi pagano per mettere in evidenza un'offerta in home, marcata "Sponsorizzato" | Dopo 20-50 mila utenti in una zona | Accordi diretti; è il modello dei volantini digitali |
| **Dati aggregati e anonimi** | Tendenze di prezzo e di ricerca vendute a marchi o catene, mai dati del singolo (GDPR) | Molto più avanti | Dipende dal volume |
| **Affiliazione / cashback** | Commissione su coupon digitali o spesa online | Opzionale | Basso all'inizio |

Esempio con 10.000 utenti attivi al mese (ipotesi): 3% Premium = 300 × \~2 € netti al mese (dopo la commissione degli store del 15-30%) ≈ 600 €/mese, più pubblicità ≈ 100-150 €/mese. Totale circa 700-750 €/mese, quindi l'app diventa un'attività vera solo oltre 50-100 mila utenti, o con accordi con le catene.

Un vincolo importante: l'utente deve fidarsi che il "negozio più conveniente" non sia pagato. Le offerte sponsorizzate vanno sempre separate e marcate, e non devono mai cambiare l'ordine del confronto.

## Lettura dei volantini con AI: costi e fedeltà

Il compromesso migliore è una "cascata": un modello economico legge tutte le pagine in modalità batch, controlli automatici trovano le righe sospette, solo quelle passano a un modello più forte, e una persona controlla un campione. Per 4-6 catene in una città il costo AI stimato è **sotto i 5 $ al mese**; il costo vero è il tempo di revisione umana.

**Ipotesi di volume:** 6 catene, volantino ogni 1-2 settimane, \~30 pagine ciascuno, alcune varianti regionali = **500-1.000 pagine al mese**. Ogni pagina è un'immagine ad alta risoluzione con \~30-40 prodotti.

| Opzione | Prezzo listino | Costo stimato per pagina | 1.000 pagine/mese | Fedeltà attesa |
| --- | --- | --- | --- | --- |
| **Claude Haiku 5.5, batch** (consigliato come base) | 0,10 $ / 0,50 $ per milione di token in/out, batch -50% | \~0,001 $ | \~1 $ | Buona su pagine ordinate; errori su pagine affollate (da misurare) |
| Claude Haiku 5.5, normale | come sopra, senza sconto | \~0,002 $ | \~2 $ | Uguale, risposta immediata |
| **Claude Sonnet 5.5, batch** (solo pagine difficili) | 2 $ / 10 $ per milione, batch -50% | \~0,02 $ | \~20 $ se usato su tutto | Alta |
| Gemini 2.5 Flash-Lite, batch | 0,05 $ / 0,20 $ per milione | \~0,001 $ | \~1 $ | Simile alla fascia economica (da misurare) |
| Mistral OCR 4.1 + piccolo LLM per strutturare | 4 $ ogni 1.000 pagine + LLM | \~0,005 $ | \~5 $ | Buon testo, ma deve poi capire quale prezzo va con quale prodotto |
| OCR classico (Tesseract) + regole | Gratis | \~0 $ | 0 $ | Bassa sui volantini (grafica, prezzi grandi, prezzi barrati) |

Come sono calcolate le stime: una pagina ad alta risoluzione vale fino a \~4.800 token immagine su Claude ([documentazione Vision](https://platform.claude.com/docs/en/build-with-claude/vision)), più \~800 token di istruzioni, e \~3.000 token di risposta JSON. Prezzi Gemini dalla [pagina prezzi Google](https://ai.google.dev/gemini-api/docs/pricing), Mistral dalla [pagina prezzi Mistral](https://docs.mistral.ai/inference/pricing). I costi per pagina sono stime mie, da verificare con una prova.

**Pipeline consigliata**

1. **Pre-elaborazione gratis.** Se il PDF ha già il testo selezionabile, estrarlo (es. pdfplumber) e mandarlo insieme all'immagine: aumenta la precisione senza costi. Saltare le pagine identiche alla settimana prima (hash della pagina).
2. **Haiku 5.5 in batch** con output strutturato (JSON con schema fisso: prodotto, marca, formato, prezzo, prezzo barrato, prezzo al kg, "con carta", date). Il batch restituisce i risultati entro 24 ore, che per volantini settimanali va benissimo.
3. **Controlli automatici gratuiti.** Prezzo al kg coerente con prezzo e formato, sconto coerente con prezzo barrato, prezzo in un intervallo plausibile per la categoria, date valide, abbinamento al catalogo sicuro.
4. **Escalation.** Solo le righe o pagine che falliscono i controlli (stima 10-20%) vengono rilette da Sonnet 5.5: circa 2-4 $ al mese in più.
5. **Revisione umana.** Controllo del 100% nelle prime 2-4 settimane, poi un campione del 5% più le righe segnalate dagli utenti con "segnala errore".

**Come scegliere davvero.** Prima di costruire tutto, etichettare a mano 20-30 pagine di volantini reali (prodotto e prezzo giusti) e confrontare 2-3 modelli su quelle: si misura la percentuale di righe corrette e il costo reale per pagina. Costa poche ore e pochi dollari, ed evita di scegliere alla cieca.

## Piano di espansione: Napoli, Campania, Italia, mondo

L'obiettivo è coprire tutte le catene, partendo da Napoli e allargando a Campania, Italia e poi altri paesi. La lettura con AI resta economica anche su scala nazionale (stima: centinaia di dollari al mese per l'Italia). Quello che cresce davvero sono la revisione umana e la manutenzione dei download dai siti delle catene, per cui ogni fase deve automatizzare di più. Tutti i volumi qui sotto sono **stime mie da verificare**, salvo dove c'è una fonte.

| Fase | Copertura | Insegne (stima) | Volantini diversi a settimana | Pagine al mese | Costo AI al mese | Revisione umana al mese |
| --- | --- | --- | --- | --- | --- | --- |
| **1. Napoli** (città e provincia) | Tutte le insegne presenti: es. Conad, Carrefour, Lidl, Eurospin, MD, Decò, Sole 365, Penny, Todis, Crai, Sigma, Pellicano | 15-25 | 30-60 | 3.000-6.000 | 12-25 $ | 10-20 ore |
| **2. Campania** | Come sopra più catene locali e varianti per provincia | 25-40 | 60-120 | 6.000-12.000 | 25-50 $ | 15-30 ore |
| **3. Italia** | Le circa 50 catene nazionali ([Wikipedia](https://en.wikipedia.org/wiki/List_of_supermarket_chains_in_Italy), \~22.500 negozi) più catene regionali | 150-300 | 600-1.500 | 60.000-150.000 | 250-600 $ | 50-150 ore (1 persona) dopo l'automazione |
| **4. Mondo** | Un paese alla volta, partendo da Spagna e Francia (mercati simili) | 100-300 per paese | \~come l'Italia per paese | \~come l'Italia per paese | 250-600 $ per paese | Partner locali o dati forniti dalle catene |

Come sono calcolate: \~25 pagine per volantino, costo medio \~0,004 $ a pagina (Haiku 5.5 in batch su tutto, più Sonnet 5.5 sul 15% delle pagine difficili), revisione di \~1 minuto per pagina controllata. Molte catene in franchising (Conad, Crai, Decò) fanno volantini diversi per zona o negozio: è il motivo per cui i volantini diversi sono molti più delle insegne.

**Come la pipeline scala**

1. **Niente letture doppie.** Molte pagine sono identiche tra regioni e negozi della stessa catena. Si confrontano le pagine con un'impronta (hash) e si legge ogni pagina una volta sola. Stima: 30-60% di pagine in meno su scala nazionale.
2. **Un "connettore" per catena.** Ogni catena ha un sito diverso da cui scaricare i volantini. Serve un piccolo script per catena con un allarme quando smette di funzionare. Con 200-300 insegne è un costo fisso di manutenzione, non di AI.
3. **Controlli automatici sempre più forti.** Oltre alle regole su prezzo al kg e sconti, il confronto con la settimana prima (stesso prodotto, stessa catena) e con le altre catene segnala i prezzi anomali.
4. **Revisione mirata.** 100% solo per le prime 2 settimane di ogni nuova catena; poi solo righe segnalate e un campione. L'obiettivo è scendere dal 20% al 3-5% di pagine controllate a livello Italia.
5. **Gli utenti come controllori.** "Segnala errore" e foto di scontrini e cartellini confermano o correggono i prezzi gratis, e aggiungono i prezzi normali (non in offerta).
6. **Accordi diretti a livello Italia.** Con decine di migliaia di utenti, chiedere alle catene principali un file con le offerte: dati perfetti e meno lavoro. Un'alternativa è comprare una licenza dei dati da un aggregatore, anche se oggi il principale (ShopFully) è un concorrente.
7. **Mondo.** In ogni paese si ripete lo stesso schema. I modelli AI leggono già molte lingue; il lavoro nuovo è il catalogo prodotti locale, i connettori e le regole legali del paese.

Consiglio pratico: lanciare a Napoli con 5-6 catene grandi per le prime settimane, misurare la qualità, poi aggiungere le altre insegne napoletane. Coprire tutta Napoli prima di allargare conta più della velocità: per l'utente un'app che non ha il suo supermercato non serve.

## Rischi principali

Il rischio più grande è la qualità e la copertura dei dati: se i prezzi sono sbagliati o mancano catene, l'utente smette di fidarsi dopo la prima spesa. Per questo l'MVP parte piccolo, in una sola città.

| Rischio | Impatto | Come ridurlo |
| --- | --- | --- |
| Dati incompleti o sbagliati (volantini per regione, errori di lettura AI) | Alto | Una città, poche catene, revisione manuale, pulsante "segnala errore", data di validità sempre visibile |
| Solo prezzi in offerta, non prezzi normali | Alto | Spiegarlo nell'app; più avanti aggiungere prezzi da scontrini degli utenti |
| Problemi legali con catene o aggregatori | Medio | Solo dati testuali, link alla fonte, parere legale prima del lancio, puntare ad accordi con le catene |
| Concorrenza di ShopFully, che ha già dati e accordi | Medio | Puntare su lista abituale e percorso, che oggi loro non fanno; muoversi in nicchia locale |
| Confrontare prodotti "equivalenti" (formati e marche diverse) | Medio | Prezzo al kg/litro, abbinamento con codici a barre, regole semplici per categoria |
| Pochi utenti all'inizio, quindi poco crowdsourcing | Medio | MVP utile anche senza contributi degli utenti |
| Monetizzazione: gli utenti pagano poco per app di risparmio | Medio | Premium con ricette, poi eventuali accordi pubblicitari con catene (ipotesi) |
| Privacy su posizione e carte fedeltà | Basso-medio | GDPR dall'inizio: consensi, cifratura, cancellazione dati |

## Domande aperte

- [ ] Napoli è la città di partenza: quali sono secondo te le 5-6 catene più usate in città?
- [ ] Chi sviluppa l'app: tu da solo, con altri, o vuoi che Claude scriva il codice? Che esperienza di programmazione hai?
- [ ] È un progetto personale/di studio o vuoi farne un'azienda (budget, tempi)?
- [ ] Va bene mostrare solo i prezzi in offerta nell'MVP, spiegandolo all'utente?
- [ ] Confronto per prodotto identico, per categoria (prezzo al kg) o entrambi?
- [ ] Prima iOS, Android o entrambi?

## Fonti

- [Portolano Cavallo – Screen scraping: to what extent is it lawful? (2019)](https://portolano.it/newsletter/portolano-cavallo-inform-digital-ip/screen-scraping-to-what-extent-is-it-lawful)
- [Forbes Italia – ShopFully (2022)](https://forbes.it/2022/10/14/shopfully-tech-company-shopping-online-offline)
- [EconomyUp – Drive to store, storia di ShopFully (2021)](https://www.economyup.it/retail/drive-to-store-levoluzione-del-volantino-digitale-nella-storia-di-shopfully-ex-doveconviene/)
- [StartupItalia – ShopFully acquisisce PromoQui e VolantinoFacile (2020)](https://startupitalia.eu/130277-20200519-shopfully-acquisisce-promoqui-volantinofacile)
- [Fastweb – Le migliori app per confrontare i prezzi](https://www.fastweb.it/web-e-digital/le-migliori-app-per-confrontare-i-prezzi-e-risparmiare-con-la-spesa)
- [Superbuono su App Store](https://apps.apple.com/it/app/superbuono/id6470840922)
- [Open Prices – Open Food Facts](https://openfoodfacts.github.io/open-prices)
