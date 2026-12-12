import httpx
import pytest

from pipeline.connettori import ConnettoreCrai, RobotsVieta
from pipeline.connettori.crai import negozi_da_json, volantini_da_pagina

PAGINA = "https://crai.it/negozi-e-volantini/6240-crai-extra-flli-scotto"
# Struttura ridotta della pagina reale (12/12/2026)
HTML = """
<h1>CRAI EXTRA F.LLI SCOTTO</h1><p>VIA CAPPELLA 581 - Monte di Procida</p>
<h3>Le nostre offerte</h3>
<p>SCONTI SOTTO L' ALBERO</p>
<a class="MuiButton" href="https://strapi.crai.it/uploads/volantino_abc123.pdf"><span>Leggi il volantino</span></a>
<a href="">Condividi</a><a href="">Scarica</a>
<a href="https://strapi.crai.it/uploads/codice_etico_f73500bebf.pdf">Codice etico</a>
"""
JSON = {
    "puntiVenditas": [
        {"id": "2993", "slug": "6240-crai-extra-flli-scotto", "nomeCommerciale": "CRAI EXTRA F.LLI SCOTTO",
         "location": {"coordinates": {"lat": "40.806056", "lng": "14.054138"}},
         "indirizzo": "VIA CAPPELLA 581", "comune": "Monte di Procida"},
        {"id": "1", "slug": "1000-crai-milano", "nomeCommerciale": "CRAI MILANO",
         "location": {"coordinates": {"lat": "45.46", "lng": "9.19"}}, "indirizzo": "VIA X", "comune": "Milano"},
        {"id": "2", "slug": "rotto", "location": None},
    ]
}


def test_volantini_da_pagina():
    vs = volantini_da_pagina(HTML, PAGINA)
    assert len(vs) == 1
    v = vs[0]
    assert v.titolo == "SCONTI SOTTO L' ALBERO"
    assert str(v.url_pdf).endswith("volantino_abc123.pdf")
    assert str(v.url_fonte) == PAGINA


def test_negozi_da_json_salta_righe_incomplete():
    negozi = negozi_da_json(JSON)
    assert [n.id_esterno for n in negozi] == ["crai-6240", "crai-1000"]
    assert negozi[0].indirizzo == "Via Cappella 581"


def _connettore(robots: str) -> ConnettoreCrai:
    def risposte(req: httpx.Request) -> httpx.Response:
        if req.url.path == "/robots.txt":
            return httpx.Response(200, text=robots)
        if req.url.path.startswith("/api/store-locator"):
            return httpx.Response(200, json=JSON)
        return httpx.Response(200, text=HTML)

    return ConnettoreCrai(client=httpx.Client(transport=httpx.MockTransport(risposte)), pausa=0)


def test_scopri_solo_negozi_vicini():
    c = _connettore("User-Agent: *\nDisallow: /*?_rsc=\n")
    vicini = c.negozi_vicini(40.7975, 14.0495, 10)
    assert [n.comune for n in vicini] == ["Monte di Procida"]
    assert len(c.scopri(vicini)) == 1


def test_rispetta_robots_txt():
    c = _connettore("User-Agent: *\nDisallow: /\n")
    with pytest.raises(RobotsVieta):
        c.negozi()
