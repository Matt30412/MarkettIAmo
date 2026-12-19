"""Connettori delle catene dell'area pilota Monte di Procida / Bacoli / Pozzuoli (oltre a Crai).

Stato al 19/12/2026. Ogni scheda dice cosa è stato verificato e cosa manca; `pagine` resta vuoto
finché una persona non ha controllato a mano la pagina ufficiale e i suoi termini d'uso.
Fonti: docs/analisi-area-monte-di-procida-bacoli.md §3 e docs/connettori-area-pilota.md.

Il container di sviluppo non raggiunge i siti delle catene: struttura e test si basano su fixture
(tests/test_connettori_area_pilota.py) da riconfermare con la rete prima di attivare i job schedulati.
"""

from __future__ import annotations

from .pagina_ufficiale import ConnettorePaginaVolantini

ZONA_PILOTA = "Campi Flegrei"  # = zone_volantino.nome nel seed


class ConnettoreMD(ConnettorePaginaVolantini):
    catena_id = "md"
    host_ammessi = frozenset({"www.mdspa.it", "mdspa.it"})
    pagine = {ZONA_PILOTA: "https://www.mdspa.it/volantino/"}
    note_fonte = (
        "Pagina ufficiale https://www.mdspa.it/volantino/ (robots.txt permette tutto, 12/12/2026). "
        "Il 19/12/2026 l'HTML statico mostra lo sfogliatore e dice che il PDF è scaricabile, ma senza "
        "link diretto: se il connettore trova zero PDF, va verificato dal browser quale indirizzo usa "
        "il tasto 'Scarica' e se il volantino dipende dal punto vendita scelto."
    )


class ConnettoreDesparCentroSud(ConnettorePaginaVolantini):
    catena_id = "despar"
    host_ammessi = frozenset({"www.mydespar.it", "mydespar.it"})
    pagine: dict[str, str] = {}
    note_fonte = (
        "Despar Centro-Sud (Vibian è affiliato) pubblica i PDF sul sito ufficiale in "
        "https://www.mydespar.it/public/volantini/ (verificato su un catalogo il 19/12/2026). "
        "Manca la pagina indice per l'area di Napoli: da individuare e aggiungere in `pagine`."
    )


class ConnettoreDeco(ConnettorePaginaVolantini):
    catena_id = "deco"
    # resources.volantinopiu.it è la piattaforma con cui Multicedi pubblica i PDF Decò: si usa
    # solo se il link arriva da una pagina ufficiale Decò/Multicedi, mai cercandolo altrove.
    host_ammessi = frozenset({"resources.volantinopiu.it"})
    pagine: dict[str, str] = {}
    note_fonte = (
        "PDF Decò Campania ospitati su resources.volantinopiu.it. Manca la pagina ufficiale "
        "Decò/Multicedi che li linka: senza, il connettore non parte. Aggiungere l'host del sito "
        "ufficiale in `host_ammessi` insieme alla pagina."
    )


class ConnettoreConad(ConnettorePaginaVolantini):
    catena_id = "conad"
    host_ammessi = frozenset({"www.conad.it"})
    pagine: dict[str, str] = {}
    note_fonte = (
        "Volantino per singolo negozio da https://www.conad.it/ricerca-negozi. robots.txt blocca "
        "/excel-volantini.xlsx: segnale che non vogliono estrazioni massive, quindi solo le pagine "
        "dei 8-9 negozi della zona, mai l'export. Pagine negozio da verificare con la rete."
    )


def _senza_fonte(catena: str, nome: str, nota: str) -> type[ConnettorePaginaVolantini]:
    """Catena presente in zona ma senza una fonte ufficiale ancora individuata."""
    return type(
        f"Connettore{nome}",
        (ConnettorePaginaVolantini,),
        {"catena_id": catena, "host_ammessi": frozenset(), "pagine": {}, "note_fonte": nota, "__doc__": nota},
    )


ConnettoreDok = _senza_fonte(
    "dok", "Dok", "Gruppo Megamark: volantino visto solo su aggregatori e app MegaApp. Sito ufficiale da individuare."
)
ConnettoreSisa = _senza_fonte("sisa", "Sisa", "Cooperativa Sisa Centro-Sud: sito ufficiale con volantini da individuare.")
ConnettoreSigma = _senza_fonte("sigma", "Sigma", "Sigma (Licola): sito ufficiale con volantini da individuare.")
ConnettoreFamila = _senza_fonte("famila", "Famila", "Famila (Via Campana): sito ufficiale con volantini da individuare.")
ConnettoreEte = _senza_fonte("ete", "Ete", "Etè (Via Pisciarelli): sito ufficiale con volantini da individuare.")
ConnettoreEnnesi = _senza_fonte(
    "ennesi", "Ennesi", "Ennesi Supermercati (Bacoli): volantino visto solo su aggregatori; sito ufficiale da individuare."
)
ConnettoreSole365 = _senza_fonte(
    "sole365",
    "Sole365",
    "https://www.sole365.it non ha una sezione volantino (verificato il 19/12/2026); il negozio più "
    "vicino è a Quarto, appena fuori dal raggio di 10 km.",
)

CONNETTORI_AREA_PILOTA: tuple[type[ConnettorePaginaVolantini], ...] = (
    ConnettoreMD,
    ConnettoreDesparCentroSud,
    ConnettoreDeco,
    ConnettoreConad,
    ConnettoreDok,
    ConnettoreSisa,
    ConnettoreSigma,
    ConnettoreFamila,
    ConnettoreEte,
    ConnettoreEnnesi,
    ConnettoreSole365,
)
