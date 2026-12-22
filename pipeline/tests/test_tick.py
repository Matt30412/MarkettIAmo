"""Il ciclo di lavorazione dei volantini, con un database finto che applica i cambi di stato."""

from __future__ import annotations

from datetime import datetime
from typing import Any

import httpx
import pytest

from pipeline import tick
from pipeline.connettori.catene import ConnettoreMD
from pipeline.estrattori import ErroreEstrattore
from pipeline.modelli import PaginaRenderizzata, RigaLetta, RisultatoEstrazione
from pipeline.stati import Stato
from pipeline.supabase_client import ConflittoSupabase

URL_PDF = "https://www.mdspa.it/v.pdf"


class DbFinto:
    def __init__(self, *volantini: dict[str, Any], pagine: int = 0) -> None:
        self.volantini = {v["id"]: {"tentativi": 0, "catena_id": "md", "url_pdf": URL_PDF, **v} for v in volantini}
        self.pagine = {n: self._pagina(n) for n in range(1, pagine + 1)}
        self.righe: dict[int, list[Any]] = {}
        self.immagini: dict[str, bytes] = {}

    @staticmethod
    def _pagina(numero: int) -> dict[str, Any]:
        return {
            "id": numero, "numero": numero, "percorso_immagine": f"p{numero}",
            "hash_immagine": "a" * 64, "testo_pdf": None, "stato": "da_leggere",
        }

    def ottieni_volantini_per_stato(
        self, stato: Stato, *, limite: int = 20, fermi_da_prima_di: datetime | None = None
    ) -> list[dict[str, Any]]:
        trovati = [dict(v) for v in self.volantini.values() if v["stato"] == stato]
        if fermi_da_prima_di is not None:
            trovati = [v for v in trovati if v.get("fermo")]
        return trovati[:limite]

    def cambia_stato_volantino(self, vol_id: int, *, da: Stato, a: Stato, **campi: Any) -> bool:
        vol = self.volantini[vol_id]
        if vol["stato"] != da:
            return False
        hash_pdf = campi.get("hash_pdf")
        if hash_pdf and any(v.get("hash_pdf") == hash_pdf for i, v in self.volantini.items() if i != vol_id):
            raise ConflittoSupabase("409")
        vol.update(stato=a, **campi)
        return True

    def aggiorna_volantino(self, vol_id: int, **campi: Any) -> None:
        self.volantini[vol_id].update(campi)

    def carica_immagine_pagina(self, percorso: str, png: bytes) -> None:
        self.immagini[percorso] = png

    def inserisci_pagina(self, vol_id: int, numero: int, percorso: str, hash_immagine: str, **_: Any) -> None:
        self.pagine[numero] = self._pagina(numero)

    def ottieni_pagine_volantino(self, vol_id: int) -> list[dict[str, Any]]:
        return [dict(p) for p in self.pagine.values()]

    def aggiorna_pagina(self, pagina_id: int, **campi: Any) -> None:
        self.pagine[pagina_id].update(campi)

    def scarica_immagine_pagina(self, percorso: str) -> bytes:
        return b"png"

    def sostituisci_righe_estratte(self, pagina_id: int, righe: list[Any]) -> None:
        self.righe[pagina_id] = righe


class EstrattoreFinto:
    provider = modello = "finto"

    def __init__(self, rotte: set[int] = frozenset()) -> None:
        self.rotte = rotte
        self.lette: list[int] = []
        self.chiuso = False

    def estrai(self, pagina: PaginaRenderizzata) -> RisultatoEstrazione:
        self.lette.append(pagina.numero)
        if pagina.numero in self.rotte:
            raise ErroreEstrattore("provider giù")
        return RisultatoEstrazione(provider="finto", modello="finto", righe=[RigaLetta(nome="Pasta", prezzo="1")])

    def close(self) -> None:
        self.chiuso = True


def _md(contenuto: bytes = b"%PDF-1.7 prova", chiamate: list[str] | None = None):
    def risposte(req: httpx.Request) -> httpx.Response:
        if chiamate is not None:
            chiamate.append(str(req.url))
        return httpx.Response(404) if req.url.path == "/robots.txt" else httpx.Response(200, content=contenuto)

    client = httpx.Client(transport=httpx.MockTransport(risposte))
    return {"md": lambda: ConnettoreMD(client=client, pausa=0)}


@pytest.fixture(autouse=True)
def _render_finto(monkeypatch):
    pagina = PaginaRenderizzata(numero=1, png_bytes=b"png", hash_immagine="a" * 64)
    monkeypatch.setattr(tick, "renderizza_pdf", lambda pdf, dpi: [pagina])


def _esegui(db: DbFinto, estrattore: EstrattoreFinto | None = None, **kw: Any) -> dict[str, int]:
    return tick.esegui_tick(db, crea=lambda _: estrattore or EstrattoreFinto(), **({"connettori": _md()} | kw))


def test_dal_pdf_alla_revisione():
    db, estrattore = DbFinto({"id": 1, "stato": Stato.SCOPERTO, "tentativi": 2}), EstrattoreFinto()
    esito = _esegui(db, estrattore)
    assert esito == {"ripresi": 0, "scaricati": 1, "letti": 1, "errori": 0}
    assert db.volantini[1]["stato"] == Stato.IN_REVISIONE
    assert db.volantini[1]["tentativi"] == 0  # i tentativi di un passo non pesano sul successivo
    assert len(db.righe[1]) == 1 and estrattore.chiuso


def test_fonte_non_ufficiale_o_senza_connettore_va_subito_in_errore():
    chiamate: list[str] = []
    db = DbFinto(
        {"id": 1, "stato": Stato.SCOPERTO, "url_pdf": "https://cdn.altrosito.example/v.pdf"},
        {"id": 2, "stato": Stato.SCOPERTO, "catena_id": "sconosciuta"},
        {"id": 3, "stato": Stato.SCOPERTO, "url_pdf": None},
    )
    assert _esegui(db, connettori=_md(chiamate=chiamate))["errori"] == 3
    assert all(v["stato"] == Stato.ERRORE for v in db.volantini.values())
    assert "host non ufficiale" in db.volantini[1]["errore"]
    assert "nessun connettore" in db.volantini[2]["errore"]
    assert "url_pdf" in db.volantini[3]["errore"]
    assert chiamate == []  # nessuna richiesta verso host non ufficiali


def test_errore_temporaneo_si_ritenta_e_non_ferma_gli_altri():
    db = DbFinto({"id": 1, "stato": Stato.SCOPERTO})
    _esegui(db, connettori=_md(b"<html>manutenzione</html>"))
    assert db.volantini[1]["stato"] == Stato.SCOPERTO and db.volantini[1]["tentativi"] == 1


def test_stesso_pdf_di_un_altro_volantino_non_si_ritenta():
    db = DbFinto({"id": 1, "stato": Stato.SCOPERTO}, {"id": 2, "stato": Stato.SCOPERTO})
    esito = _esegui(db)
    assert (esito["scaricati"], esito["errori"]) == (1, 1)
    assert db.volantini[2]["stato"] == Stato.ERRORE and "identico" in db.volantini[2]["errore"]


def test_una_pagina_rotta_non_fa_perdere_le_altre_e_si_rilegge_solo_quella():
    db, estrattore = DbFinto({"id": 1, "stato": Stato.PAGINE_PRONTE}, pagine=3), EstrattoreFinto(rotte={2})
    assert _esegui(db, estrattore)["errori"] == 1
    assert [p["stato"] for p in db.pagine.values()] == ["letta", "errore", "letta"]
    assert db.volantini[1]["stato"] == Stato.PAGINE_PRONTE
    assert "pagina 2" in db.volantini[1]["errore"]

    ripresa = EstrattoreFinto()
    assert _esegui(db, ripresa)["letti"] == 1
    assert ripresa.lette == [2]
    assert db.volantini[1]["stato"] == Stato.IN_REVISIONE


def test_provider_giu_non_si_insiste_su_tutte_le_pagine():
    db, estrattore = DbFinto({"id": 1, "stato": Stato.PAGINE_PRONTE}, pagine=40), EstrattoreFinto(rotte=set(range(41)))
    _esegui(db, estrattore)
    assert len(estrattore.lette) == tick.MAX_PAGINE_FALLITE


def test_volantino_senza_pagine_e_un_errore():
    db = DbFinto({"id": 1, "stato": Stato.PAGINE_PRONTE})
    assert _esegui(db)["errori"] == 1


def test_esecuzione_interrotta_riparte_dal_passo_precedente():
    db = DbFinto(
        {"id": 1, "stato": Stato.IN_LETTURA, "fermo": True},
        {"id": 2, "stato": Stato.IN_LETTURA},  # lo sta lavorando un'altra esecuzione: non si tocca
        {"id": 3, "stato": Stato.SCARICATO, "fermo": True, "tentativi": 2},
        pagine=1,
    )
    esito = _esegui(db)
    assert esito["ripresi"] == 2 and esito["letti"] == 1
    assert db.volantini[1]["stato"] == Stato.IN_REVISIONE
    assert db.volantini[2]["stato"] == Stato.IN_LETTURA
    assert db.volantini[3]["stato"] == Stato.ERRORE  # finiti i tentativi


def test_volantino_preso_da_un_altra_esecuzione_si_salta():
    db, estrattore = DbFinto({"id": 1, "stato": Stato.PAGINE_PRONTE}, pagine=1), EstrattoreFinto()
    originale = db.ottieni_volantini_per_stato

    def intanto_lo_prende_un_altro(stato: Stato, **kw: Any) -> list[dict[str, Any]]:
        trovati = originale(stato, **kw)
        if stato == Stato.PAGINE_PRONTE:
            db.volantini[1]["stato"] = Stato.IN_LETTURA
        return trovati

    db.ottieni_volantini_per_stato = intanto_lo_prende_un_altro  # type: ignore[method-assign]
    assert _esegui(db, estrattore) == {"ripresi": 0, "scaricati": 0, "letti": 0, "errori": 0}
    assert estrattore.lette == []
