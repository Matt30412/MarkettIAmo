"""Controlli automatici sulle righe lette (ARCHITETTURA.md §5.3).

Ogni regola restituisce True (ok), False (fallita) o None (non applicabile).
Una riga con anche un solo False va in revisione umana.
"""

from __future__ import annotations

import re
from datetime import date
from decimal import Decimal

from .modelli import RigaLetta
from .normalizza import quantita_da_formato

TOLLERANZA_PREZZO_UNITARIO = Decimal("0.03")
SCONTO_MIN, SCONTO_MAX = Decimal("0.05"), Decimal("0.70")
PREZZO_MIN, PREZZO_MAX = Decimal("0.05"), Decimal("500")


def prezzo_unitario_coerente(riga: RigaLetta) -> bool | None:
    if riga.prezzo_unitario is None or not riga.formato:
        return None
    q = quantita_da_formato(riga.formato)
    if q is None or q.valore == 0:
        return None
    atteso = riga.prezzo / q.valore
    return abs(atteso - riga.prezzo_unitario) <= atteso * TOLLERANZA_PREZZO_UNITARIO


def sconto_plausibile(riga: RigaLetta) -> bool | None:
    if riga.prezzo_prima is None:
        return None
    if riga.prezzo_prima <= riga.prezzo:
        return False
    sconto = 1 - riga.prezzo / riga.prezzo_prima
    return SCONTO_MIN <= sconto <= SCONTO_MAX


def date_nel_volantino(riga: RigaLetta, dal: date | None, al: date | None) -> bool | None:
    if dal is None or al is None or (riga.valido_dal is None and riga.valido_al is None):
        return None
    inizio = riga.valido_dal or dal
    fine = riga.valido_al or al
    return dal <= inizio <= fine <= al


def prezzo_plausibile(riga: RigaLetta) -> bool:
    return PREZZO_MIN <= riga.prezzo <= PREZZO_MAX


def formato_riconosciuto(riga: RigaLetta) -> bool | None:
    if not riga.formato or not riga.formato.strip():
        return None
    return quantita_da_formato(riga.formato) is not None


def prezzo_presente_nel_testo_pdf(riga: RigaLetta, testo_pdf: str | None) -> bool | None:
    if not testo_pdf or not testo_pdf.strip():
        return None
    q = riga.prezzo.quantize(Decimal("0.01"))
    con_punto = f"{q:.2f}"
    con_virgola = con_punto.replace(".", ",")
    varianti = [re.escape(con_virgola), re.escape(con_punto)]
    if q == q.to_integral_value():
        varianti.append(re.escape(str(int(q))))
    pattern = r"(?<!\d)(?:" + "|".join(varianti) + r")(?!\d)"
    return re.search(pattern, testo_pdf) is not None


def esegui_controlli(
    riga: RigaLetta,
    dal: date | None = None,
    al: date | None = None,
    testo_pdf: str | None = None,
) -> dict[str, bool | None]:
    esiti = {
        "prezzo_unitario_coerente": prezzo_unitario_coerente(riga),
        "sconto_plausibile": sconto_plausibile(riga),
        "date_nel_volantino": date_nel_volantino(riga, dal, al),
        "prezzo_plausibile": prezzo_plausibile(riga),
        "formato_riconosciuto": formato_riconosciuto(riga),
        "prezzo_presente_nel_testo_pdf": prezzo_presente_nel_testo_pdf(riga, testo_pdf),
        "non_incerta": not riga.incerto,
    }
    return esiti


def da_rivedere(esiti: dict[str, bool | None]) -> bool:
    return any(v is False for v in esiti.values())
