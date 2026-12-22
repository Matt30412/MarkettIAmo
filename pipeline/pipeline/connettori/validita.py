"""Lettura delle date di validità scritte nei titoli dei volantini.

Esempi riconosciuti (anche senza anno, che si deduce dalla data di riferimento):
    "dal 15 al 28 dicembre 2026"      "Dal 29 dicembre al 7 gennaio"
    "valido dal 15/12 al 28/12/2026"  "15.12 - 28.12"
    "fino al 31 dicembre"
Se il testo è ambiguo si restituisce (None, None): le date arriveranno dalla lettura del PDF.
"""

from __future__ import annotations

import re
from datetime import date

MESI = {
    "gennaio": 1, "febbraio": 2, "marzo": 3, "aprile": 4, "maggio": 5, "giugno": 6,
    "luglio": 7, "agosto": 8, "settembre": 9, "ottobre": 10, "novembre": 11, "dicembre": 12,
}
_MESE = "|".join(MESI)

# "dal 15 [dicembre] al 28 dicembre [2026]"
_TESTUALE = re.compile(
    rf"(?:dal\s+)?(\d{{1,2}})[°º]?(?:\s+({_MESE}))?(?:\s+(\d{{4}}))?\s*(?:al|-|–)\s*(\d{{1,2}})\s+({_MESE})(?:\s+(\d{{4}}))?",
    re.IGNORECASE,
)
# "15/12[/2026] al|- 28/12[/2026]" con / . o -
_NUMERICA = re.compile(
    r"(\d{1,2})[/.](\d{1,2})(?:[/.](\d{4}|\d{2}))?\s*(?:al|-|–)\s*(\d{1,2})[/.](\d{1,2})(?:[/.](\d{4}|\d{2}))?",
    re.IGNORECASE,
)
_FINO_AL = re.compile(rf"fino\s+al\s+(\d{{1,2}})\s+({_MESE})(?:\s+(\d{{4}}))?", re.IGNORECASE)


def _anno(valore: str | None) -> int | None:
    if not valore:
        return None
    n = int(valore)
    return n + 2000 if n < 100 else n


def _piu_vicina(giorno: int, mese: int, oggi: date) -> date:
    """Senza anno sul volantino vale la data più vicina a oggi: a dicembre "7 gennaio" è dell'anno dopo."""
    candidate = []
    for anno in (oggi.year - 1, oggi.year, oggi.year + 1):
        try:
            candidate.append(date(anno, mese, giorno))
        except ValueError:
            continue  # 29 febbraio di un anno non bisestile, o data impossibile
    if not candidate:
        raise ValueError(f"data impossibile: {giorno}/{mese}")
    return min(candidate, key=lambda d: abs(d - oggi))


def _costruisci(
    g1: int, m1: int, a1: int | None, g2: int, m2: int, a2: int | None, oggi: date
) -> tuple[date | None, date | None]:
    a_cavallo = m1 > m2  # "dal 29 dicembre al 7 gennaio"
    try:
        if a2 is not None:
            al = date(a2, m2, g2)
        elif a1 is not None:
            al = date(a1 + a_cavallo, m2, g2)
        else:
            al = _piu_vicina(g2, m2, oggi)
        dal = date(a1 if a1 is not None else al.year - a_cavallo, m1, g1)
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
            anno = _anno(a)
            m1 = MESI[mese.lower()]
            al = date(anno, m1, int(g)) if anno else _piu_vicina(int(g), m1, oggi)
        except ValueError:
            return None, None
        return None, al
    return None, None
