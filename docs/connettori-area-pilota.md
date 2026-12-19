# Connettori dell'area pilota (Monte di Procida / Bacoli / Pozzuoli)

Dicembre 2026 · aggiornato il 19/12/2026 · da leggere con `docs/analisi-area-monte-di-procida-bacoli.md`

## In breve

- C'è un connettore registrato per **tutte le 12 insegne** del seed (`python -m pipeline connettori`).
- **Pronto da usare oggi: nessuno in produzione**, perché per nessuna catena abbiamo ancora letto i termini d'uso. **Crai** ha la struttura verificata e funziona; gli altri aspettano la verifica della pagina ufficiale.
- **Verifica con la rete del 19/12/2026** (siti abilitati nell'ambiente): Crai funziona davvero, dalla scoperta al download del PDF (volantino "Natale", 15 MB). MD e Despar caricano i volantini **solo via JavaScript** dopo la scelta del negozio, senza link PDF nell'HTML: i connettori oggi trovano zero volantini e non aggiriamo gli sfogliatori. Despar però ha uno store locator ufficiale che ora usiamo per i negozi.
- **Da sistemare nel seed**: lo store locator Despar elenca in zona solo 3 negozi (Via Pedecone 5/bis Monte di Procida, Via Cuma 161 Bacoli, Eurospar Via Annecchino 244 Pozzuoli). I 6 "Despar Vibian" del seed presi da OpenStreetMap vanno ricontrollati: alcuni potrebbero essere a insegna Vibian e non Despar, quindi con un altro volantino.
- Regole uguali per tutti (imposte dal codice, non solo scritte): solo `https`, solo gli **host ufficiali** dichiarati dal connettore (anche dopo i redirect), `robots.txt`, pausa di 2 s tra le richieste, PDF scaricati in streaming con limite di 60 MB e controllo che siano davvero PDF. Anche `tick` scarica solo attraverso il connettore della catena.
- Mai aggregatori (DoveConviene, PromoQui, VolantinoFacile, Tiendeo): c'è un test che lo controlla.

## Stato per catena

| Catena | Negozi in zona | Connettore | Fonte ufficiale | Stato | Cosa manca |
| --- | --- | --- | --- | --- | --- |
| Crai | 3 | `ConnettoreCrai` | `crai.it` (JSON negozi) + PDF su `strapi.crai.it` | **Funzionante** (provato dal vivo il 19/12) | Leggere i termini d'uso; date di validità dal PDF |
| MD | 6 | `ConnettoreMD` | `https://www.mdspa.it/volantino/` | Verificato: volantino solo nello sfogliatore JS | Nessun PDF linkato. Serve un accordo con MD (export o API partner) |
| Despar / Vibian | 3 Despar (6 nel seed) | `ConnettoreDesparCentroSud` | Store locator `mydespar.it/SearchPdvs`; PDF in `mydespar.it/public/volantini/` | Negozi verificati e funzionanti; volantini solo via JS | Elenco ufficiale dei PDF per negozio, o accordo con Vibian |
| Decò | 6-7 | `ConnettoreDeco` | Sito `supermercatideco.it` (robots ok); PDF su `resources.volantinopiu.it` | Da verificare | Abilitare l'host `supermercatideco.it` e trovare la pagina volantini |
| Conad | 8-9 | `ConnettoreConad` | Pagina negozio da `https://www.conad.it/ricerca-negozi` | robots verificato, pagine da verificare | Pagine dei singoli negozi della zona; **mai** `/excel-volantini.xlsx` (vietato da robots.txt) |
| DOK | 3 | `ConnettoreDok` | — | Fonte non individuata | Sito Megamark con i volantini |
| Sisa | 2 | `ConnettoreSisa` | — | Fonte non individuata | Sito della cooperativa |
| Sigma | 1 | `ConnettoreSigma` | — | Fonte non individuata | — |
| Famila | 1 | `ConnettoreFamila` | — | Fonte non individuata | — |
| Etè | 1 | `ConnettoreEte` | — | Fonte non individuata | — |
| Ennesi | 1 | `ConnettoreEnnesi` | — | Fonte non individuata | Visto solo sugli aggregatori |
| Sole 365 | 0 (Quarto, appena fuori) | `ConnettoreSole365` | `sole365.it` non ha una sezione volantino (19/12) | Fonte non individuata | — |

Un connettore "senza fonte" non fa nessuna richiesta e scrive un avviso nei log: è il segnaposto che rende visibile il buco di copertura.

## Come si attiva una catena

1. Aprire la pagina ufficiale dal browser e controllare dove sono i PDF.
2. Leggere i termini d'uso del sito e `robots.txt`.
3. Nel connettore (`pipeline/pipeline/connettori/catene.py`): aggiungere la pagina in `pagine`, gli host in `host_ammessi`, `stato_verifica = "verificato"`, `termini_letti_il = "AAAA-MM-GG"` e una nota con cosa si è visto.
4. Salvare l'HTML reale come fixture e aggiungere un test (vedi `tests/test_connettori_area_pilota.py`).
5. Solo allora `scheda().pronto_per_produzione` diventa vero e la catena può entrare nei job schedulati.

Se una catena pubblica il volantino solo dentro uno sfogliatore, senza un PDF scaricabile dalla pagina, **non lo si aggira** con API non documentate: si chiede alla catena (vedi §5.4 dell'analisi, accordo diretto o API partner in `docs/api-partner.md`).

## Copertura dopo l'attivazione

Con Crai, MD, Decò, Despar e Conad attivi si coprono circa **30 dei ~40 punti vendita di catena** nel raggio di 10 km e **10 degli 11** entro 3 km. Per arrivare al 100% servono DOK, Sisa ed Ennesi (5-6 negozi) e gli indipendenti, che non hanno volantino digitale: per loro la strada è l'API partner.
