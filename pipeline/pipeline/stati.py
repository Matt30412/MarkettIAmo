"""Macchina a stati dei volantini (ARCHITETTURA.md §5.1)."""

from __future__ import annotations

from enum import StrEnum

MAX_TENTATIVI = 3


class Stato(StrEnum):
    SCOPERTO = "scoperto"
    SCARICATO = "scaricato"
    PAGINE_PRONTE = "pagine_pronte"
    IN_LETTURA = "in_lettura"
    LETTO = "letto"
    CONTROLLATO = "controllato"
    IN_REVISIONE = "in_revisione"
    PUBBLICATO = "pubblicato"
    ERRORE = "errore"


SUCCESSIVO: dict[Stato, Stato] = {
    Stato.SCOPERTO: Stato.SCARICATO,
    Stato.SCARICATO: Stato.PAGINE_PRONTE,
    Stato.PAGINE_PRONTE: Stato.IN_LETTURA,
    Stato.IN_LETTURA: Stato.LETTO,
    Stato.LETTO: Stato.CONTROLLATO,
    Stato.CONTROLLATO: Stato.IN_REVISIONE,
    Stato.IN_REVISIONE: Stato.PUBBLICATO,
}


class TransizioneNonValida(ValueError):
    pass


def avanza(attuale: Stato) -> Stato:
    try:
        return SUCCESSIVO[attuale]
    except KeyError:
        raise TransizioneNonValida(f"nessun passo dopo '{attuale}'") from None


def dopo_errore(attuale: Stato, tentativi: int) -> tuple[Stato, int]:
    """Dopo un errore si ritenta lo stesso passo; dopo MAX_TENTATIVI serve una persona."""
    tentativi += 1
    if tentativi >= MAX_TENTATIVI:
        return Stato.ERRORE, tentativi
    return attuale, tentativi
