"""Lettura delle date di validità scritte nei titoli dei volantini.

Esempi riconosciuti (anche senza anno, che si deduce dalla data di riferimento):
    "dal 15 al 28 dicembre 2026"      "Dal 29 dicembre al 7 gennaio"
    "valido dal 15/12 al 28/12/2026"  "15.12 - 28.12"
    "fino al 31 dicembre"
Se il testo è ambiguo si restituisce (None, None): le date arriveranno dalla lettura del PDF.
"""

from __future__ import annotations

import re
from datetime import date, timedelta

MESI = {
    "gennaio": 1, "febbraio": 2, "marzo": 3, "aprile": 4, "maggio": 5, "giugno": 6,
    "luglio": 7, "agosto": 8, "settembre": 9, "ottobre": 10, "novembre": 11, "dicembre": 12,
}
_MESE = "|".join(MESI)

# "dal 15 [dicembre] al 28 dicembre [2026]"
_TESTUALE = re.compile(
    rf"(?:dal\s+)?(\d{{1,2}})(?:\s+({_MESE}))?(?:\s+(\d{{4}}))?\s*(?:al|-|–)\s*(\d{{1,2}})\s+({_MESE})(?:\s+(\d{{4}}))?",
    re.IGNORECASE,
)
# "15/12[/2026] al|- 28/12[/2026]" con / . o -
_NUMERICA = re.compile(
    r"(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2,4}))?\s*(?:al|-|–)\s*(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2,4}))?",
    re.IGNORECASE,
)
_FINO_AL = re.compile(rf"fino\s+al\s+(\d{{1,2}})\s+({_MESE})(?:\s+(\d{{4}}))?", re.IGNORECASE)


def _anno(valore: str | None) -> int | None:
    if not valore:
        return None
    n = int(valore)
    return n + 2000 if n < 100 else n


def _costruisci(
    g1: int, m1: int, a1: int | None, g2: int, m2: int, a2: int | None, oggi: date
) -> tuple[date | None, date | None]:
    try:
        anno_al = a2 or a1 or oggi.year
        al = date(anno_al, m2, g2)
        anno_dal = a1 or (anno_al - 1 if m1 > m2 else anno_al)
        dal = date(anno_dal, m1, g1)
        if a2 is None and a1 is None and al < oggi - timedelta(days=180):
            # "dal 29 dicembre al 7 gennaio" letto a dicembre: il 7 gennaio è dell'anno dopo.
            dal, al = date(dal.year + 1, m1, g1), date(al.year + 1, m2, g2)
    except ValueError:
        return None, None
    if al < dal or (al - dal).days > 62:
        return None, None  # nessun volantino dura più di due mesi: lettura sbagliata
    return dal, al


def date_validita(testo: str | None, oggi: date | None = None) -> tuple[date | None, date | None]:
    if not testo:
        return None, None
    oggi = oggi or date.today()
    testo = " ".join(testo.split())

    if m := _TESTUALE.search(testo):
        g1, mese1, a1, g2, mese2, a2 = m.groups()
        m2 = MESI[mese2.lower()]
        m1 = MESI[mese1.lower()] if mese1 else m2
        return _costruisci(int(g1), m1, _anno(a1), int(g2), m2, _anno(a2), oggi)
    if m := _NUMERICA.search(testo):
        g1, m1, a1, g2, m2, a2 = m.groups()
        return _costruisci(int(g1), int(m1), _anno(a1), int(g2), int(m2), _anno(a2), oggi)
    if m := _FINO_AL.search(testo):
        g, mese, a = m.groups()
        try:
            al = date(_anno(a) or oggi.year, MESI[mese.lower()], int(g))
        except ValueError:
            return None, None
        return None, al
    return None, None
