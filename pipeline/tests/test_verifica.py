import hashlib
import json
from datetime import date
from decimal import Decimal

import httpx

from pipeline.estrattori import crea_estrattore
from pipeline.modelli import PaginaRenderizzata, RigaLetta, RisultatoEstrazione
from pipeline.verifica import verifica_pagina


def _pagina(testo_pdf: str | None = "Barilla Spaghetti n.5 500 g € 0,89") -> PaginaRenderizzata:
    png = b"\x89PNG\r\n\x1a\nmock"
    return PaginaRenderizzata(
        numero=1,
        png_bytes=png,
        hash_immagine=hashlib.sha256(png).hexdigest(),
        testo_pdf=testo_pdf,
    )


def _verificatore_mock(righe_json: list[dict], contatore: dict[str, int]):
    def handler(req: httpx.Request) -> httpx.Response:
        contatore["chiamate"] += 1
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": json.dumps(righe_json)}}]},
        )

    return crea_estrattore(
        "glm-vl",
        api_key="test-key",
        client=httpx.Client(transport=httpx.MockTransport(handler)),
    )


def test_verifica_alta_confidenza_e_check_ok_non_chiama_verificatore():
    contatore = {"chiamate": 0}
    verificatore = _verificatore_mock([], contatore)
    estrazione = RisultatoEstrazione(
        provider="qwen-vl",
        modello="Qwen/Qwen2.5-VL-72B-Instruct",
        righe=[
            RigaLetta(
                nome="Spaghetti n.5",
                marca="Barilla",
                formato="500 g",
                prezzo=Decimal("0.89"),
                prezzo_prima=Decimal("1.29"),
                prezzo_unitario=Decimal("1.78"),
                confidenza=0.95,
            )
        ],
    )

    verificate = verifica_pagina(
        _pagina(),
        estrazione,
        verificatore=verificatore,
        dal=date(2026, 12, 5),
        al=date(2026, 12, 15),
    )
    assert contatore["chiamate"] == 0
    assert len(verificate) == 1
    assert verificate[0].stato == "da_controllare"
    assert verificate[0].verifica_secondaria is None
    assert verificate[0].controlli["prezzo_presente_nel_testo_pdf"] is True


def test_verifica_bassa_confidenza_con_accordo_resta_da_controllare():
    contatore = {"chiamate": 0}
    verificatore = _verificatore_mock(
        [
            {
                "nome": "Spaghetti n.5",
                "marca": "Barilla",
                "formato": "0,5 kg",
                "prezzo": "0,89",
                "confidenza": 0.97,
            }
        ],
        contatore,
    )
    estrazione = RisultatoEstrazione(
        provider="qwen-vl",
        modello="Qwen/Qwen2.5-VL-72B-Instruct",
        righe=[
            RigaLetta(
                nome="Spaghetti n.5",
                marca="Barilla",
                formato="500 g",
                prezzo=Decimal("0.89"),
                confidenza=0.72,
            )
        ],
    )

    verificate = verifica_pagina(_pagina(), estrazione, verificatore=verificatore)
    assert contatore["chiamate"] == 1
    assert verificate[0].stato == "da_controllare"
    assert verificate[0].verifica_secondaria is not None
    assert verificate[0].verifica_secondaria.accordo_prezzo is True
    assert verificate[0].verifica_secondaria.accordo_formato is True
    assert verificate[0].verifica_secondaria.modello_verificatore == "zai-org/GLM-4.5V"


def test_verifica_disaccordo_tra_modelli_imposta_da_rivedere():
    contatore = {"chiamate": 0}
    verificatore = _verificatore_mock(
        [
            {
                "nome": "Spaghetti n.5",
                "marca": "Barilla",
                "formato": "1 kg",
                "prezzo": 1.19,
            },
            {
                "nome": "Passata",
                "marca": "Mutti",
                "formato": "700 g",
                "prezzo": 1.19,
            },
        ],
        contatore,
    )
    estrazione = RisultatoEstrazione(
        provider="qwen-vl",
        modello="Qwen/Qwen2.5-VL-72B-Instruct",
        righe=[
            RigaLetta(
                nome="Spaghetti n.5",
                marca="Barilla",
                formato="500 g",
                prezzo=Decimal("0.89"),
                confidenza=0.60,
            ),
            RigaLetta(
                nome="Passata",
                marca="Mutti",
                formato="700 g",
                prezzo=Decimal("1.19"),
                confidenza=0.80,
            ),
        ],
    )

    verificate = verifica_pagina(
        _pagina("Barilla Spaghetti 0,89 Passata Mutti 1,19"),
        estrazione,
        verificatore=verificatore,
    )
    # Il verificatore viene invocato una sola volta per pagina
    assert contatore["chiamate"] == 1
    assert verificate[0].stato == "da_rivedere"
    assert verificate[0].verifica_secondaria is not None
    assert verificate[0].verifica_secondaria.accordo_prezzo is False
    assert verificate[0].verifica_secondaria.accordo_formato is False
    assert len(verificate[0].verifica_secondaria.differenze) == 2
    assert verificate[1].stato == "da_controllare"


def test_verifica_check_fallito_senza_verificatore_va_da_rivedere():
    estrazione = RisultatoEstrazione(
        provider="locale",
        modello="Qwen/Qwen2.5-VL-7B-Instruct",
        righe=[
            RigaLetta(
                nome="Caffè",
                formato="250 g",
                prezzo=Decimal("3.49"),
                confidenza=0.95,
            )
        ],
    )
    # Prezzo 3,49 assente dal testo_pdf -> check False -> da_rivedere
    verificate = verifica_pagina(_pagina("Caffè 250 g € 2,99"), estrazione)
    assert verificate[0].controlli["prezzo_presente_nel_testo_pdf"] is False
    assert verificate[0].stato == "da_rivedere"


def _riga_dubbia() -> RisultatoEstrazione:
    riga = RigaLetta(nome="Spaghetti n.5", marca="Barilla", formato="500 g", prezzo=Decimal("0.89"), confidenza=0.5)
    return RisultatoEstrazione(provider="qwen-vl", modello="m", righe=[riga])


def test_riga_dubbia_senza_seconda_lettura_va_a_una_persona():
    assert verifica_pagina(_pagina(), _riga_dubbia())[0].stato == "da_rivedere"


def test_verificatore_giu_non_fa_perdere_la_prima_lettura():
    verificatore = crea_estrattore(
        "glm-vl", api_key="k", client=httpx.Client(transport=httpx.MockTransport(lambda _: httpx.Response(503)))
    )
    verificate = verifica_pagina(_pagina(), _riga_dubbia(), verificatore=verificatore)
    assert [v.stato for v in verificate] == ["da_rivedere"]
    assert verificate[0].verifica_secondaria is None
