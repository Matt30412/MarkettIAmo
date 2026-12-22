"""Macchina a stati dei volantini (ARCHITETTURA.md §5.1)."""

from __future__ import annotations

from enum import StrEnum

MAX_TENTATIVI = 3


class Stato(StrEnum):
    """In ordine di lavorazione. I passaggi li fanno `tick.py` e il pannello admin (pubblicazione)."""

    SCOPERTO = "scoperto"
    SCARICATO = "scaricato"
    PAGINE_PRONTE = "pagine_pronte"
    IN_LETTURA = "in_lettura"
    LETTO = "letto"
    CONTROLLATO = "controllato"
    IN_REVISIONE = "in_revisione"
    PUBBLICATO = "pubblicato"
    ERRORE = "errore"


def dopo_errore(attuale: Stato, tentativi: int) -> tuple[Stato, int]:
    """Dopo un errore si ritenta lo stesso passo; dopo MAX_TENTATIVI serve una persona."""
    tentativi += 1
    if tentativi >= MAX_TENTATIVI:
        return Stato.ERRORE, tentativi
    return attuale, tentativi
