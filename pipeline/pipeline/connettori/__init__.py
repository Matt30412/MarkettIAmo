"""Connettori: uno per catena, con due responsabilità (ARCHITETTURA.md §5.1).

Regole valide per tutti:
- si leggono SOLO i siti ufficiali delle catene, mai gli aggregatori (DoveConviene, PromoQui,
  VolantinoFacile...): i loro termini vietano uso commerciale e robot (docs/analisi-…md §5);
- ogni connettore dichiara i suoi `host_ammessi`: pagine e PDF fuori da quegli host non si leggono;
- host e robots.txt si ricontrollano a ogni redirect (robots.txt in errore 5xx = non si legge);
- si fanno pause tra le richieste;
- i PDF si scaricano in streaming con un limite di dimensione e si controlla che siano PDF;
- non si salvano né si pubblicano immagini: il PDF resta nello Storage privato;
- un connettore va in produzione solo se `scheda().pronto_per_produzione` (fonte verificata a
  mano e termini d'uso letti).
"""

from .base import (
    Connettore,
    FileTroppoGrande,
    FonteNonAmmessa,
    NonUnPdf,
    RobotsVieta,
    SchedaFonte,
)
from .catene import CONNETTORI_AREA_PILOTA
from .crai import ConnettoreCrai

REGISTRO: dict[str, type[Connettore]] = {
    c.catena_id: c for c in (ConnettoreCrai, *CONNETTORI_AREA_PILOTA)
}

__all__ = [
    "REGISTRO",
    "Connettore",
    "ConnettoreCrai",
    "FileTroppoGrande",
    "FonteNonAmmessa",
    "NonUnPdf",
    "RobotsVieta",
    "SchedaFonte",
]
