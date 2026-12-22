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

from ..modelli import VolantinoScoperto
from .base import NegozioCatena
from .pagina_ufficiale import ConnettorePaginaVolantini, volantini_da_html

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


def volantini_da_pagina(html: str, url_pagina: str) -> list[VolantinoScoperto]:
    return volantini_da_html(
        html,
        url_pagina,
        catena_id=ConnettoreCrai.catena_id,
        zona=_slug(url_pagina),
        host_ammessi=ConnettoreCrai.host_ammessi,
        testo_link_richiesto=ConnettoreCrai.testo_link_richiesto,
    )


def _slug(url_pagina: str) -> str:
    return url_pagina.rstrip("/").rsplit("/", 1)[-1]


class ConnettoreCrai(ConnettorePaginaVolantini):
    catena_id = "crai"
    host_ammessi = frozenset({"crai.it", "strapi.crai.it"})
    # La pagina del negozio linka anche altri PDF (codice etico...): vale solo questo link.
    testo_link_richiesto = "leggi il volantino"
    stato_verifica = "verificato"
    termini_letti_il = None  # TODO: leggere i termini d'uso di crai.it prima di andare in produzione
    note_fonte = (
        "Verificato a mano il 12/12/2026: JSON negozi /api/store-locator/all, pagina negozio con "
        "link 'Leggi il volantino' a PDF su strapi.crai.it. Volantino per singolo negozio."
    )

    def negozi(self) -> list[NegozioCatena]:
        return negozi_da_json(self.get(API_NEGOZI).json())

    def pagine_da_leggere(self, negozi: list[NegozioCatena]) -> dict[str, str]:
        return {_slug(n.url_pagina): n.url_pagina for n in negozi if n.url_pagina}
