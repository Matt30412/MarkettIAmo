"""Normalizzazione di testi e formati letti dai volantini."""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from decimal import Decimal

_UNITA = {
    "kg": ("kg", Decimal(1)),
    "g": ("kg", Decimal("0.001")),
    "gr": ("kg", Decimal("0.001")),
    "hg": ("kg", Decimal("0.1")),
    "l": ("l", Decimal(1)),
    "lt": ("l", Decimal(1)),
    "litri": ("l", Decimal(1)),
    "litro": ("l", Decimal(1)),
    "cl": ("l", Decimal("0.01")),
    "ml": ("l", Decimal("0.001")),
    "pz": ("pz", Decimal(1)),
    "pezzi": ("pz", Decimal(1)),
    "uova": ("pz", Decimal(1)),
    "rotoli": ("pz", Decimal(1)),
}

_RE_FORMATO = re.compile(
    r"^\s*(?:(?P<n>\d+)\s*[x×]\s*)?(?P<q>\d+(?:[.,]\d+)?)\s*(?P<u>[a-z]+)\.?\s*$", re.IGNORECASE
)


@dataclass(frozen=True)
class Quantita:
    valore: Decimal
    unita: str  # 'kg' | 'l' | 'pz'


def testo_normalizzato(testo: str) -> str:
    """Minuscole, senza accenti, spazi singoli: la chiave degli alias prodotto."""
    senza_accenti = "".join(
        c for c in unicodedata.normalize("NFKD", testo) if not unicodedata.combining(c)
    )
    return re.sub(r"\s+", " ", re.sub(r"[^\w\s,.%]", " ", senza_accenti.lower())).strip()


def quantita_da_formato(formato: str) -> Quantita | None:
    """'500 g' → 0.5 kg; '6 x 1,5 l' → 9 l; '6 uova' → 6 pz. None se non riconosciuto."""
    m = _RE_FORMATO.match(formato.replace(" ", " "))
    if not m:
        return None
    unita = _UNITA.get(m["u"].lower())
    if unita is None:
        return None
    base, fattore = unita
    n = Decimal(m["n"]) if m["n"] else Decimal(1)
    q = Decimal(m["q"].replace(",", "."))
    return Quantita(valore=(n * q * fattore).normalize(), unita=base)
