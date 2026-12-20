"""Connettori: uno per catena, con due responsabilità (ARCHITETTURA.md §5.1).

Regole valide per tutti:
- si leggono SOLO i siti ufficiali delle catene, mai gli aggregatori (DoveConviene, PromoQui,
  VolantinoFacile...): i loro termini vietano uso commerciale e robot (docs/analisi-…md §5);
- si rispetta robots.txt e si fanno pause tra le richieste;
- non si salvano né si pubblicano immagini: il PDF resta nello Storage privato.
"""

from .base import Connettore, IndirizzoNonConsentito, NonUnPdf, RispostaTroppoGrande, RobotsVieta
from .crai import ConnettoreCrai

REGISTRO: dict[str, type[Connettore]] = {
    ConnettoreCrai.catena_id: ConnettoreCrai,
}

__all__ = [
    "REGISTRO",
    "Connettore",
    "ConnettoreCrai",
    "IndirizzoNonConsentito",
    "NonUnPdf",
    "RispostaTroppoGrande",
    "RobotsVieta",
]
