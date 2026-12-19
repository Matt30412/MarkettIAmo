"""Connettore generico: "pagina ufficiale dei volantini con link ai PDF".

È lo schema più comune tra le catene della zona: una pagina del sito della catena (per zona o per
negozio) con uno o più link a PDF. Ogni catena configura:
- `host_ammessi`: i soli host da cui leggere pagine e PDF;
- `pagine`: zona volantino → URL della pagina ufficiale (vuoto finché non è verificato);
- eventuali parole che escludono PDF che non sono volantini (regolamenti, privacy...).

Nessun accesso a sfogliatori/API non documentate: se una catena pubblica il volantino solo
dentro uno sfogliatore, il connettore restituisce zero volantini e lo dice nei log, invece di
aggirarlo. Prima si verificano a mano struttura del sito e termini d'uso.
"""

from __future__ import annotations

import logging
from datetime import date
from html.parser import HTMLParser
from typing import ClassVar
from urllib.parse import urljoin, urlsplit

from ..modelli import VolantinoScoperto
from .base import Connettore, NegozioCatena
from .validita import date_validita

log = logging.getLogger(__name__)

PAROLE_ESCLUSE_PREDEFINITE = frozenset(
    {"regolamento", "privacy", "codice etico", "condizioni generali", "informativa", "bilancio", "modulo"}
)


class _LinkPdf(HTMLParser):
    """Raccoglie i link a PDF con il loro testo e il testo che li precede (spesso il titolo)."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.trovati: list[tuple[str, str, str | None]] = []  # (href, testo link, testo precedente)
        self._href: str | None = None
        self._testo: list[str] = []
        self._precedente: str | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "a":
            self._href = dict(attrs).get("href")
            self._testo = []

    def handle_endtag(self, tag: str) -> None:
        if tag == "a" and self._href is not None:
            percorso = urlsplit(self._href).path.lower()
            if percorso.endswith(".pdf"):
                self.trovati.append((self._href, " ".join(self._testo).strip(), self._precedente))
            self._href = None

    def handle_data(self, data: str) -> None:
        testo = data.strip()
        if not testo:
            return
        if self._href is not None:
            self._testo.append(testo)
        else:
            self._precedente = testo


def volantini_da_html(
    html: str,
    url_pagina: str,
    *,
    catena_id: str,
    zona: str | None,
    host_ammessi: frozenset[str],
    parole_escluse: frozenset[str] = PAROLE_ESCLUSE_PREDEFINITE,
    oggi: date | None = None,
) -> list[VolantinoScoperto]:
    """Estrae i volantini da una pagina ufficiale. Funzione pura: testabile con fixture HTML."""
    parser = _LinkPdf()
    parser.feed(html)
    visti: set[str] = set()
    risultato: list[VolantinoScoperto] = []
    for href, testo_link, precedente in parser.trovati:
        url_pdf = urljoin(url_pagina, href)
        parti = urlsplit(url_pdf)
        if parti.scheme != "https" or (parti.hostname or "").lower() not in host_ammessi:
            log.info("%s: scarto PDF fuori dagli host ufficiali: %s", catena_id, url_pdf)
            continue
        testi = " ".join(t for t in (precedente, testo_link, parti.path.rsplit("/", 1)[-1]) if t)
        if any(p in testi.lower() for p in parole_escluse):
            continue
        if url_pdf in visti:
            continue
        visti.add(url_pdf)
        # Titolo: il testo del link se descrittivo, altrimenti quello che lo precede.
        generico = testo_link.lower() in {"", "scarica", "pdf", "download", "sfoglia", "leggi il volantino"}
        titolo = precedente if generico else testo_link
        dal, al = date_validita(f"{precedente or ''} {testo_link}", oggi)
        risultato.append(
            VolantinoScoperto(
                catena_id=catena_id,
                titolo=titolo,
                url_fonte=url_pagina,  # nell'app si linka la pagina ufficiale, non il file
                url_pdf=url_pdf,
                zona=zona,
                valido_dal=dal,
                valido_al=al,
            )
        )
    return risultato


class ConnettorePaginaVolantini(Connettore):
    """Base per le catene con una pagina ufficiale per zona che linka i PDF."""

    pagine: ClassVar[dict[str, str]] = {}
    parole_escluse: ClassVar[frozenset[str]] = PAROLE_ESCLUSE_PREDEFINITE

    def scopri(self, negozi: list[NegozioCatena] | None = None) -> list[VolantinoScoperto]:
        if not self.pagine:
            log.warning("%s: nessuna pagina ufficiale configurata (%s)", self.catena_id, self.note_fonte)
            return []
        volantini: list[VolantinoScoperto] = []
        for zona, url in self.pagine.items():
            html = self.get(url).text  # FonteNonAmmessa / RobotsVieta salgono: sono da correggere
            trovati = volantini_da_html(
                html,
                url,
                catena_id=self.catena_id,
                zona=zona,
                host_ammessi=self.host_ammessi,
                parole_escluse=self.parole_escluse,
            )
            if not trovati:
                log.warning("%s: nessun PDF nella pagina %s: il sito potrebbe essere cambiato", self.catena_id, url)
            volantini += trovati
        return volantini
