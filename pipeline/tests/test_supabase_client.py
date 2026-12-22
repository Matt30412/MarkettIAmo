import json
from datetime import date
from decimal import Decimal

import httpx
import pytest

from pipeline.modelli import EsitoVerificaIncrociata, RigaLetta, RigaVerificata, VolantinoScoperto
from pipeline.stati import Stato
from pipeline.supabase_client import ErroreSupabase, SupabaseClient


def test_supabase_client_storage_e_staging():
    chiamate: list[tuple[str, str, dict | None, bytes | None]] = []

    def handler(req: httpx.Request) -> httpx.Response:
        assert req.headers["apikey"] == "srv-key"
        assert req.headers["Authorization"] == "Bearer srv-key"
        body_json = None
        raw = req.content
        if req.headers.get("content-type", "").startswith("application/json") and raw:
            body_json = json.loads(raw)
        chiamate.append((req.method, req.url.path, body_json, raw))

        if req.url.path == "/storage/v1/object/volantini/volantini/10/pagina_001.png":
            return httpx.Response(200, json={"Key": "volantini/10/pagina_001.png"})
        if req.url.path == "/rest/v1/volantini" and req.method == "POST":
            return httpx.Response(201, json=[{"id": 10, **(body_json or {})}])
        if req.url.path == "/rest/v1/volantini" and req.method == "PATCH":
            return httpx.Response(200, json=[{"id": 10, **(body_json or {})}])
        if req.url.path == "/rest/v1/pagine" and req.method == "POST":
            return httpx.Response(201, json=[{"id": 55, **(body_json or {})}])
        if req.url.path == "/rest/v1/righe_estratte" and req.method == "DELETE":
            # Solo la pagina indicata e solo le righe che nessuno ha ancora revisionato.
            assert req.url.params["pagina_id"] == "eq.55"
            assert req.url.params["stato"] == "in.(da_controllare,da_rivedere)"
            return httpx.Response(204)
        if req.url.path == "/rest/v1/righe_estratte" and req.method == "POST":
            return httpx.Response(
                201,
                json=[{"id": idx + 1, **r} for idx, r in enumerate(body_json or [])],
            )
        return httpx.Response(404, text="not found")

    db = SupabaseClient(
        url="https://demo.supabase.co",
        service_role_key="srv-key",
        client=httpx.Client(transport=httpx.MockTransport(handler)),
    )

    vol = VolantinoScoperto(
        catena_id="crai",
        titolo="Offerte di Natale",
        url_fonte="https://crai.it/volantino",
        url_pdf="https://crai.it/volantino.pdf",
        valido_dal=date(2026, 12, 5),
        valido_al=date(2026, 12, 15),
    )
    v_row = db.inserisci_volantino(vol, hash_pdf="a" * 64)
    assert v_row["id"] == 10
    assert v_row["stato"] == "scoperto"

    v_upd = db.aggiorna_volantino(10, stato=Stato.PAGINE_PRONTE)
    assert v_upd["stato"] == "pagine_pronte"

    chiave = db.carica_immagine_pagina("volantini/10/pagina_001.png", b"\x89PNGfake")
    assert chiave == "volantini/10/pagina_001.png"

    p_row = db.inserisci_pagina(
        10,
        1,
        chiave,
        "b" * 64,
        testo_pdf="Barilla Spaghetti 500 g € 0,89",
        upsert=True,
    )
    assert p_row["id"] == 55

    riga_ver = RigaVerificata(
        riga=RigaLetta(
            nome="Spaghetti n.5",
            marca="Barilla",
            formato="500 g",
            prezzo=Decimal("0.89"),
            prezzo_prima=Decimal("1.29"),
            solo_con_carta=False,
            confidenza=0.81,
        ),
        provider="qwen-vl",
        modello="Qwen/Qwen2.5-VL-72B-Instruct",
        controlli={"prezzo_plausibile": True, "formato_riconosciuto": True},
        stato="da_rivedere",
        confidenza=0.81,
        verifica_secondaria=EsitoVerificaIncrociata(
            accordo_prezzo=False,
            accordo_formato=True,
            differenze=["prezzo: 0.89 vs 0.99"],
            modello_verificatore="zai-org/GLM-4.5V",
            provider_verificatore="glm-vl",
            prezzo_verificatore=Decimal("0.99"),
            formato_verificatore="500 g",
        ),
    )

    righe_db = db.sostituisci_righe_estratte(55, [riga_ver])
    assert len(righe_db) == 1
    record = righe_db[0]
    assert record["pagina_id"] == 55
    assert record["provider"] == "qwen-vl"
    assert record["modello"] == "Qwen/Qwen2.5-VL-72B-Instruct"
    assert record["confidenza"] == 0.81
    assert record["prezzo"] == "0.89"
    assert record["stato"] == "da_rivedere"
    assert record["verifica_secondaria"]["accordo_prezzo"] is False
    assert record["controlli"]["prezzo_plausibile"] is True


def test_supabase_client_errore_credenziali_e_http(monkeypatch):
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)
    with pytest.raises(ErroreSupabase, match="SUPABASE_URL"):
        SupabaseClient()

    def err_handler(req: httpx.Request) -> httpx.Response:
        return httpx.Response(401, text="invalid jwt")

    db = SupabaseClient(
        url="https://demo.supabase.co",
        service_role_key="bad-key",
        client=httpx.Client(transport=httpx.MockTransport(err_handler)),
    )
    with pytest.raises(ErroreSupabase, match="401"):
        db.ottieni_volantini_per_stato(Stato.SCOPERTO)
