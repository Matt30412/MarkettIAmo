"""Connettori delle catene dell'area pilota, testati con fixture (il container non raggiunge i siti)."""

from __future__ import annotations

from datetime import date
from typing import Any

import httpx
import pytest

from pipeline.__main__ import esegui_tick
from pipeline.connettori import REGISTRO, FileTroppoGrande, FonteNonAmmessa, RobotsVieta
from pipeline.connettori.catene import ConnettoreMD, ZONA_PILOTA
from pipeline.connettori.pagina_ufficiale import volantini_da_html
from pipeline.connettori.validita import date_validita
from pipeline.stati import Stato

OGGI = date(2026, 12, 19)
PAGINA_MD = "https://www.mdspa.it/volantino/"

# Struttura plausibile di una pagina "volantini" con link diretti ai PDF: il caso da gestire bene
# quando una catena li espone. Contiene di proposito link da scartare.
HTML_PAGINA = """
<main>
  <h2>Volantino in corso</h2>
  <p>Natale conveniente - dal 15 al 28 dicembre 2026</p>
  <a class="btn" href="/wp-content/uploads/volantino-natale.pdf">Scarica</a>
  <p>Speciale Capodanno</p>
  <a href="https://www.mdspa.it/wp-content/uploads/capodanno.pdf">Dal 29 dicembre al 7 gennaio</a>
  <a href="https://www.mdspa.it/wp-content/uploads/volantino-natale.pdf">Scarica di nuovo</a>
  <a href="https://cdn.altrosito.example/volantino.pdf">Mirror non ufficiale</a>
  <a href="http://www.mdspa.it/wp-content/uploads/vecchio.pdf">Link non sicuro</a>
  <a href="/wp-content/uploads/Regolamento_concorso.pdf">Regolamento concorso</a>
  <a href="/negozi/">Negozi</a>
</main>
"""


def test_registro_copre_tutte_le_catene_del_seed():
    catene_seed = {
        "conad", "deco", "crai", "despar", "md", "dok", "sisa", "sigma", "famila", "ete", "ennesi", "sole365",
    }
    assert set(REGISTRO) == catene_seed


def test_nessun_connettore_legge_aggregatori():
    vietati = ("doveconviene", "promoqui", "volantinofacile", "tiendeo", "shopfully")
    for cls in REGISTRO.values():
        host = " ".join(cls.host_ammessi) + " " + " ".join(getattr(cls, "pagine", {}).values())
        assert not any(v in host for v in vietati), cls.catena_id


def test_solo_fonti_verificate_e_con_termini_letti_vanno_in_produzione():
    for cls in REGISTRO.values():
        s = cls.scheda()
        assert s.pronto_per_produzione == (s.stato == "verificato" and s.termini_letti_il is not None)
        assert s.note, f"{cls.catena_id}: manca la nota sulla fonte"


def test_volantini_da_html_filtra_host_https_doppioni_e_regolamenti():
    vs = volantini_da_html(
        HTML_PAGINA, PAGINA_MD, catena_id="md", zona=ZONA_PILOTA,
        host_ammessi=ConnettoreMD.host_ammessi, oggi=OGGI,
    )
    assert [str(v.url_pdf) for v in vs] == [
        "https://www.mdspa.it/wp-content/uploads/volantino-natale.pdf",
        "https://www.mdspa.it/wp-content/uploads/capodanno.pdf",
    ]
    natale, capodanno = vs
    assert natale.titolo == "Natale conveniente - dal 15 al 28 dicembre 2026"  # link "Scarica": titolo dal testo prima
    assert (natale.valido_dal, natale.valido_al) == (date(2026, 12, 15), date(2026, 12, 28))
    assert (capodanno.valido_dal, capodanno.valido_al) == (date(2026, 12, 29), date(2027, 1, 7))
    assert all(str(v.url_fonte) == PAGINA_MD and v.zona == ZONA_PILOTA for v in vs)


def _client(robots: str, pagine: dict[str, httpx.Response]) -> tuple[httpx.Client, list[str]]:
    chiamate: list[str] = []

    def risposte(req: httpx.Request) -> httpx.Response:
        chiamate.append(str(req.url))
        if req.url.path == "/robots.txt":
            return httpx.Response(200, text=robots)
        return pagine.get(str(req.url), httpx.Response(404))

    return httpx.Client(transport=httpx.MockTransport(risposte)), chiamate


def test_scopri_md_con_fixture():
    client, _ = _client("User-agent: *\nAllow: /\n", {PAGINA_MD: httpx.Response(200, text=HTML_PAGINA)})
    vs = ConnettoreMD(client=client, pausa=0).scopri([])
    assert len(vs) == 2 and all(v.catena_id == "md" for v in vs)


def test_scopri_rispetta_robots():
    client, chiamate = _client("User-agent: *\nDisallow: /volantino/\n", {})
    with pytest.raises(RobotsVieta):
        ConnettoreMD(client=client, pausa=0).scopri([])
    assert chiamate == ["https://www.mdspa.it/robots.txt"]


def test_catene_senza_fonte_non_fanno_richieste():
    for catena in ("dok", "sisa", "sigma", "famila", "ete", "ennesi", "sole365", "deco", "conad", "despar"):
        client, chiamate = _client("", {})
        assert REGISTRO[catena](client=client, pausa=0).scopri([]) == []
        assert chiamate == [], catena


def test_scarica_pdf_solo_da_host_ufficiali_anche_dopo_redirect():
    pdf = b"%PDF-1.7 contenuto"
    ok = "https://www.mdspa.it/wp-content/uploads/v.pdf"
    redirect = "https://www.mdspa.it/wp-content/uploads/redirect.pdf"
    client, _ = _client(
        "",
        {
            ok: httpx.Response(200, content=pdf),
            redirect: httpx.Response(302, headers={"location": "https://cdn.altrosito.example/v.pdf"}),
            "https://cdn.altrosito.example/v.pdf": httpx.Response(200, content=pdf),
        },
    )
    client.follow_redirects = True
    c = ConnettoreMD(client=client, pausa=0)
    assert c.scarica_pdf(ok) == pdf
    with pytest.raises(FonteNonAmmessa):
        c.scarica_pdf("https://cdn.altrosito.example/v.pdf")
    with pytest.raises(FonteNonAmmessa):
        c.scarica_pdf("http://www.mdspa.it/wp-content/uploads/v.pdf")
    with pytest.raises(FonteNonAmmessa):
        c.scarica_pdf(redirect)


def test_scarica_pdf_limite_dimensione_e_tipo():
    url = "https://www.mdspa.it/v.pdf"
    client, _ = _client("", {url: httpx.Response(200, content=b"%PDF-" + b"x" * 2000)})
    c = ConnettoreMD(client=client, pausa=0)
    with pytest.raises(FileTroppoGrande):
        c.scarica_pdf(url, max_bytes=1000)

    client, _ = _client("", {url: httpx.Response(200, content=b"<html>non un pdf</html>")})
    with pytest.raises(ValueError, match="non è un PDF"):
        ConnettoreMD(client=client, pausa=0).scarica_pdf(url)


@pytest.mark.parametrize(
    ("testo", "atteso"),
    [
        ("dal 15 al 28 dicembre 2026", (date(2026, 12, 15), date(2026, 12, 28))),
        ("Dal 29 dicembre al 7 gennaio", (date(2026, 12, 29), date(2027, 1, 7))),
        ("valido dal 15/12 al 28/12/2026", (date(2026, 12, 15), date(2026, 12, 28))),
        ("Offerte 2.1 - 13.1.27", (date(2027, 1, 2), date(2027, 1, 13))),
        ("fino al 31 dicembre", (None, date(2026, 12, 31))),
        ("dal 31 febbraio al 3 marzo", (None, None)),  # data impossibile
        ("dal 1 gennaio al 30 giugno 2026", (None, None)),  # troppo lungo per un volantino
        ("Sconti sotto l'albero", (None, None)),
        (None, (None, None)),
    ],
)
def test_date_validita(testo, atteso):
    assert date_validita(testo, OGGI) == atteso


class _DbFinto:
    """Il minimo di SupabaseClient che serve al primo passo di `tick`."""

    def __init__(self, volantini: list[dict[str, Any]]) -> None:
        self.volantini = volantini
        self.aggiornamenti: list[dict[str, Any]] = []

    def ottieni_volantini_per_stato(self, stato: Stato, *, limite: int = 20) -> list[dict[str, Any]]:
        return self.volantini if stato == Stato.SCOPERTO else []

    def aggiorna_volantino(self, vol_id: int, **campi: Any) -> None:
        self.aggiornamenti.append({"id": vol_id, **campi})


def test_tick_scarica_solo_tramite_il_connettore_della_catena():
    client, chiamate = _client("", {})
    db = _DbFinto(
        [
            {"id": 1, "catena_id": "md", "url_pdf": "https://cdn.altrosito.example/v.pdf", "tentativi": 0},
            {"id": 2, "catena_id": "sconosciuta", "url_pdf": "https://www.mdspa.it/v.pdf", "tentativi": 0},
        ]
    )
    esito = esegui_tick(db, connettori={"md": lambda: ConnettoreMD(client=client, pausa=0)})  # type: ignore[arg-type]
    assert esito["errori"] == 2 and esito["scaricati"] == 0
    errori = {a["id"]: a["errore"] for a in db.aggiornamenti}
    assert "host non ufficiale" in errori[1]
    assert "nessun connettore" in errori[2]
    assert chiamate == []  # nessuna richiesta verso host non ufficiali


def test_despar_negozi_dallo_store_locator_ufficiale():
    """Fixture = risposta reale di /SearchPdvs del 19/12/2026 per Monte di Procida."""
    import json
    from pathlib import Path

    from pipeline.connettori.catene import ConnettoreDesparCentroSud, negozi_despar_da_json

    dati = json.loads((Path(__file__).parent / "fixture" / "despar_searchpdvs_monte_di_procida.json").read_text())
    negozi = negozi_despar_da_json(dati + [{"codice": "x"}])  # riga rotta: saltata
    assert [n.id_esterno for n in negozi] == ["despar-3374", "despar-3372", "despar-3"]
    assert negozi[0].comune == "Monte di Procida"
    assert str(negozi[0].url_pagina).startswith("https://www.mydespar.it/pdv/")

    url = "https://www.mydespar.it/SearchPdvs?lat=40.7975&lng=14.0495"
    client, chiamate = _client("User-agent: *\nDisallow:\n", {url: httpx.Response(200, json=dati)})
    vicini = ConnettoreDesparCentroSud(client=client, pausa=0).negozi_vicini(40.7975, 14.0495, raggio_km=4)
    assert [n.comune for n in vicini] == ["Monte di Procida", "Bacoli"]  # Pozzuoli (5,9 km) escluso
    assert chiamate[-1] == url
