"""Connettori delle catene dell'area pilota Monte di Procida / Bacoli / Pozzuoli (oltre a Crai).

Stato al 19/12/2026. Ogni scheda dice cosa è stato verificato e cosa manca; `pagine` resta vuoto
finché una persona non ha controllato a mano la pagina ufficiale e i suoi termini d'uso.
Fonti: docs/analisi-area-monte-di-procida-bacoli.md §3 e docs/connettori-area-pilota.md.

Il 19/12/2026 i siti di Crai, MD, Despar e Conad sono stati controllati con la rete (robots.txt e
struttura); le fixture dei test vengono da quelle risposte o ne riproducono la struttura.
"""

from __future__ import annotations

from typing import Any

from .base import NegozioCatena
from .geo import distanza_km
from .pagina_ufficiale import ConnettorePaginaVolantini

ZONA_PILOTA = "Campi Flegrei"  # = zone_volantino.nome nel seed


class ConnettoreMD(ConnettorePaginaVolantini):
    catena_id = "md"
    host_ammessi = frozenset({"www.mdspa.it", "mdspa.it"})
    pagine = {ZONA_PILOTA: "https://www.mdspa.it/volantino/"}
    note_fonte = (
        "Verificato con la rete il 19/12/2026: robots.txt permette tutto, ma /volantino/ e le pagine "
        "/punti-vendita/ caricano sfogliatore ed elenco negozi via JavaScript dopo la scelta del "
        "punto vendita (cookie pv_preferito); nell'HTML non c'è nessun link a PDF di volantino. "
        "Il connettore oggi trova zero volantini: serve un accordo con MD o un export ufficiale, "
        "non si aggira lo sfogliatore."
    )


URL_DESPAR = "https://www.mydespar.it"


def negozi_despar_da_json(dati: list[dict[str, Any]]) -> list[NegozioCatena]:
    """Risposta di /SearchPdvs (lo store locator del sito ufficiale) → negozi."""
    negozi: list[NegozioCatena] = []
    for pv in dati:
        try:
            negozi.append(
                NegozioCatena(
                    id_esterno=f"despar-{int(pv['codice'])}",
                    nome=f"{str(pv.get('insegna') or 'Despar').title()} {str(pv['indirizzo']).strip()}",
                    indirizzo=str(pv["indirizzo"]).strip() or None,
                    comune=str(pv.get("citta") or "").strip(),
                    lat=float(pv["lat"]),
                    lng=float(pv["lng"]),
                    url_pagina=f"{URL_DESPAR}/pdv/{pv['url']}" if pv.get("url") else None,
                )
            )
        except (KeyError, TypeError, ValueError):
            continue  # riga incompleta: si salta, non si inventa
    return negozi


class ConnettoreDesparCentroSud(ConnettorePaginaVolantini):
    catena_id = "despar"
    host_ammessi = frozenset({"www.mydespar.it", "mydespar.it"})
    pagine: dict[str, str] = {}
    note_fonte = (
        "Despar Centro-Sud (Vibian è affiliato). Verificato con la rete il 19/12/2026: robots.txt "
        "permette tutto; lo store locator del sito (/SearchPdvs?lat=&lng=) restituisce i negozi "
        "della zona con coordinate (usato da negozi_vicini). La pagina /volantini mostra i volantini "
        "solo via JavaScript dopo la scelta del negozio, senza link PDF nell'HTML; i PDF stanno in "
        "/public/volantini/. Manca un elenco ufficiale dei PDF per negozio: zero volantini finora."
    )

    def negozi_vicini(self, lat: float, lng: float, raggio_km: float = 10) -> list[NegozioCatena]:
        risposta = self.get(f"{URL_DESPAR}/SearchPdvs?lat={lat:.4f}&lng={lng:.4f}")
        return [
            n for n in negozi_despar_da_json(risposta.json()) if distanza_km(lat, lng, n.lat, n.lng) <= raggio_km
        ]


class ConnettoreDeco(ConnettorePaginaVolantini):
    catena_id = "deco"
    # resources.volantinopiu.it è la piattaforma con cui Multicedi pubblica i PDF Decò: si usa
    # solo se il link arriva da una pagina ufficiale Decò/Multicedi, mai cercandolo altrove.
    host_ammessi = frozenset({"resources.volantinopiu.it"})
    pagine: dict[str, str] = {}
    note_fonte = (
        "PDF Decò Campania ospitati su resources.volantinopiu.it. Il sito ufficiale è "
        "supermercatideco.it (robots.txt permette tutto tranne /public/*.xml, 19/12/2026): va "
        "trovata la sua pagina volantini e aggiunto l'host in `host_ammessi` insieme alla pagina."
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
