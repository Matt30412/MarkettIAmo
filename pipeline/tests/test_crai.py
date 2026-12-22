import httpx
import pytest

from pipeline.connettori import (
    ConnettoreCrai,
    FileTroppoGrande,
    FonteNonAmmessa,
    NonUnPdf,
    RobotsVieta,
)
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


# --- sicurezza dei download -----------------------------------------------------------------

PDF = b"%PDF-1.7\n...contenuto del volantino..."


def _connettore_con(risposte) -> ConnettoreCrai:
    def gestore(req: httpx.Request) -> httpx.Response:
        if req.url.path == "/robots.txt":
            return httpx.Response(200, text="User-Agent: *\nDisallow: /*?_rsc=\n")
        return risposte(req)

    return ConnettoreCrai(client=httpx.Client(transport=httpx.MockTransport(gestore)), pausa=0)


def test_scarica_pdf_dal_dominio_ufficiale():
    c = _connettore_con(lambda req: httpx.Response(200, content=PDF))
    assert c.scarica_pdf("https://strapi.crai.it/uploads/v.pdf") == PDF


@pytest.mark.parametrize(
    "url",
    [
        "https://evil.example/v.pdf",          # altro dominio
        "https://crai.it.evil.example/v.pdf",  # dominio che "inizia come" crai.it
        "https://evilcrai.it/v.pdf",           # dominio che "finisce come" crai.it
        "https://crai.it:8443/v.pdf",          # porta non standard
        "https://utente:segreto@crai.it/v.pdf",  # credenziali nell'indirizzo
        "https://crai.it:porta/v.pdf",         # indirizzo malformato
    ],
)
def test_rifiuta_domini_non_ufficiali(url):
    c = _connettore_con(lambda req: httpx.Response(200, content=PDF))
    with pytest.raises(FonteNonAmmessa):
        c.scarica_pdf(url)


def test_redirect_verso_altro_dominio_rifiutato():
    def risposte(req):
        if req.url.host == "strapi.crai.it":
            return httpx.Response(302, headers={"location": "http://169.254.169.254/latest/meta-data/"})
        return httpx.Response(200, content=PDF)

    c = _connettore_con(risposte)
    with pytest.raises(FonteNonAmmessa):
        c.scarica_pdf("https://strapi.crai.it/uploads/v.pdf")


def test_redirect_nello_stesso_dominio_seguito():
    def risposte(req):
        if req.url.path == "/vecchio.pdf":
            return httpx.Response(301, headers={"location": "/uploads/nuovo.pdf"})
        return httpx.Response(200, content=PDF)

    c = _connettore_con(risposte)
    assert c.scarica_pdf("https://strapi.crai.it/vecchio.pdf") == PDF


def test_troppi_redirect():
    c = _connettore_con(lambda req: httpx.Response(302, headers={"location": "/giro.pdf"}))
    with pytest.raises(httpx.TooManyRedirects):
        c.scarica_pdf("https://strapi.crai.it/giro.pdf")


def test_rifiuta_file_troppo_grande():
    c = _connettore_con(lambda req: httpx.Response(200, content=PDF + b"x" * 2000))
    with pytest.raises(FileTroppoGrande):
        c.get("https://strapi.crai.it/uploads/v.pdf", max_bytes=1000)


def test_rifiuta_file_che_non_e_un_pdf():
    c = _connettore_con(lambda req: httpx.Response(200, content=b"<html>non un pdf</html>"))
    with pytest.raises(NonUnPdf):
        c.scarica_pdf("https://strapi.crai.it/uploads/v.pdf")


def test_robots_in_errore_vieta_tutto():
    def gestore(req):
        if req.url.path == "/robots.txt":
            return httpx.Response(503)
        return httpx.Response(200, json=JSON)

    c = ConnettoreCrai(client=httpx.Client(transport=httpx.MockTransport(gestore)), pausa=0)
    with pytest.raises(RobotsVieta):
        c.negozi()


def test_robots_si_ricontrolla_dopo_un_redirect():
    def gestore(req):
        if req.url.path == "/robots.txt":
            return httpx.Response(200, text="User-Agent: *\nDisallow: /privato/\n")
        if req.url.path == "/v.pdf":
            return httpx.Response(302, headers={"location": "/privato/v.pdf"})
        return httpx.Response(200, content=PDF)

    c = ConnettoreCrai(client=httpx.Client(transport=httpx.MockTransport(gestore)), pausa=0)
    with pytest.raises(RobotsVieta):
        c.scarica_pdf("https://strapi.crai.it/v.pdf")


def test_un_negozio_giu_non_ferma_gli_altri():
    def risposte(req):
        if req.url.path.startswith("/api/store-locator"):
            return httpx.Response(200, json=JSON)
        return httpx.Response(500) if "milano" in req.url.path else httpx.Response(200, text=HTML)

    c = _connettore_con(risposte)
    negozi = c.negozi()
    assert [v.zona for v in c.scopri(negozi)] == ["6240-crai-extra-flli-scotto"]
    with pytest.raises(httpx.HTTPStatusError):  # tutto giù = errore, non "zero volantini"
        c.scopri(negozi[1:])


def test_risposta_compressa_letta_correttamente():
    import gzip

    corpo = gzip.compress(HTML.encode())
    c = _connettore_con(lambda req: httpx.Response(200, content=corpo, headers={"content-encoding": "gzip"}))
    assert "Leggi il volantino" in c.get(PAGINA).text
