"""Connettore Crai (crai.it).

Verificato il 12/12/2026:
- anagrafica: JSON pubblico `https://crai.it/api/store-locator/all?filters=[]`
  → {"puntiVenditas": [{id, slug, nomeCommerciale, location.coordinates.lat/lng, indirizzo, comune, ...}]}
- volantino per singolo negozio: pagina `https://crai.it/negozi-e-volantini/<slug>` con un link
  "Leggi il volantino" che punta a un PDF su strapi.crai.it/uploads/...; il titolo dell'offerta
  è il testo che precede il link (es. "SCONTI SOTTO L' ALBERO").
- robots.txt: blocca solo `/*?_rsc=`.
Da fare: leggere le date di validità (non sono nella pagina: vanno prese dal PDF in lettura).
"""

from __future__ import annotations

from html.parser import HTMLParser

from ..modelli import VolantinoScoperto
from .base import Connettore, NegozioCatena

BASE = "https://crai.it"
API_NEGOZI = f"{BASE}/api/store-locator/all?filters=[]"


def negozi_da_json(dati: dict) -> list[NegozioCatena]:
    negozi = []
    for pv in dati.get("puntiVenditas", []):
        try:
            coord = pv["location"]["coordinates"]
            negozi.append(
                NegozioCatena(
                    id_esterno=f"crai-{pv['slug'].split('-', 1)[0]}",
                    nome=(pv.get("nomeCommerciale") or "Crai").strip(),
                    indirizzo=(pv.get("indirizzo") or "").strip().title() or None,
                    comune=(pv.get("comune") or "").strip(),
                    lat=float(coord["lat"]),
                    lng=float(coord["lng"]),
                    url_pagina=f"{BASE}/negozi-e-volantini/{pv['slug']}",
                )
            )
        except (KeyError, TypeError, ValueError):
            continue  # riga incompleta: si salta, non si inventa
    return negozi


class _LinkVolantino(HTMLParser):
    """Trova i link "Leggi il volantino" e il testo che li precede (il titolo dell'offerta)."""

    def __init__(self) -> None:
        super().__init__()
        self.trovati: list[tuple[str, str | None]] = []
        self._href: str | None = None
        self._testo_link: list[str] = []
        self._ultimo_testo: str | None = None

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            self._href = dict(attrs).get("href")
            self._testo_link = []

    def handle_endtag(self, tag):
        if tag == "a" and self._href is not None:
            testo = " ".join(self._testo_link).strip().lower()
            if "leggi il volantino" in testo and self._href.lower().endswith(".pdf"):
                self.trovati.append((self._href, self._ultimo_testo))
            self._href = None

    def handle_data(self, data):
        testo = data.strip()
        if not testo:
            return
        if self._href is not None:
            self._testo_link.append(testo)
        else:
            self._ultimo_testo = testo


def volantini_da_pagina(html: str, url_pagina: str) -> list[VolantinoScoperto]:
    parser = _LinkVolantino()
    parser.feed(html)
    visti, risultato = set(), []
    for href, titolo in parser.trovati:
        if href in visti:
            continue
        visti.add(href)
        risultato.append(
            VolantinoScoperto(
                catena_id="crai",
                titolo=titolo,
                url_fonte=url_pagina,  # nell'app si linka la pagina ufficiale del negozio
                url_pdf=href,
                zona=url_pagina.rsplit("/", 1)[-1],  # volantino per singolo negozio
            )
        )
    return risultato


class ConnettoreCrai(Connettore):
    catena_id = "crai"
    host_ammessi = frozenset({"crai.it", "strapi.crai.it"})
    stato_verifica = "verificato"
    termini_letti_il = None  # TODO: leggere i termini d'uso di crai.it prima di andare in produzione
    note_fonte = (
        "Verificato a mano il 12/12/2026: JSON negozi /api/store-locator/all, pagina negozio con "
        "link 'Leggi il volantino' a PDF su strapi.crai.it. Volantino per singolo negozio."
    )

    def negozi(self) -> list[NegozioCatena]:
        return negozi_da_json(self.get(API_NEGOZI).json())

    def scopri(self, negozi: list[NegozioCatena]) -> list[VolantinoScoperto]:
        volantini: list[VolantinoScoperto] = []
        for n in negozi:
            if n.url_pagina:
                volantini += volantini_da_pagina(self.get(n.url_pagina).text, n.url_pagina)
        return volantini
