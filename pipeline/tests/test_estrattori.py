import hashlib
import io
import json
import sys
from decimal import Decimal
from types import SimpleNamespace

import httpx
import pytest

from pipeline.estrattori import (
    REGISTRO_ESTRATTORI,
    ErroreEstrattore,
    EstrattoreMinerU,
    EstrattoreOpenAICompat,
    crea_estrattore,
    estrai_righe_da_markdown,
    estrai_testo_da_mineru_json,
    parsa_righe_json,
)
from pipeline.estrattori.base import parsa_decimale
from pipeline.modelli import PaginaRenderizzata
from pipeline.pdf_renderer import DipendenzePdfMancanti, renderizza_pdf


def _pagina(numero: int = 1, testo_pdf: str | None = "Spaghetti Barilla 500 g € 0,89") -> PaginaRenderizzata:
    png = b"\x89PNG\r\n\x1a\nfake-png"
    return PaginaRenderizzata(
        numero=numero,
        png_bytes=png,
        hash_immagine=hashlib.sha256(png).hexdigest(),
        testo_pdf=testo_pdf,
    )


def test_parsa_righe_json_fences_virgole_e_scarto_malformate():
    raw = """Ecco le offerte trovate:
    ```json
    [
      {
        "nome": "Spaghetti n.5",
        "marca": "Barilla",
        "formato": "500 g",
        "prezzo": "0,89 €",
        "prezzo_prima": "1,29",
        "solo_con_carta": "si",
        "condizioni": "max 3 pezzi",
        "confidenza": "94%"
      },
      {
        "nome": "",
        "prezzo": "1.99"
      },
      {
        "nome": "Prodotto senza prezzo valido",
        "prezzo": "-2.00"
      },
      "elemento_non_oggetto",
      {
        "nome": "Passata Classica",
        "marca": "Mutti",
        "formato": "700 g",
        "prezzo": 1.19,
        "confidenza": 0.91
      }
    ]
    ```
    """
    righe, grezzi = parsa_righe_json(raw)
    assert len(grezzi) == 4
    assert len(righe) == 2
    assert righe[0].nome == "Spaghetti n.5"
    assert righe[0].prezzo == Decimal("0.89")
    assert righe[0].prezzo_prima == Decimal("1.29")
    assert righe[0].solo_con_carta is True
    assert righe[0].condizioni == "max 3 pezzi"
    assert righe[0].confidenza == 0.94
    assert righe[1].nome == "Passata Classica"
    assert righe[1].prezzo == Decimal("1.19")


@pytest.mark.parametrize(
    ("provider", "modello_atteso"),
    [
        ("qwen-vl", "Qwen/Qwen2.5-VL-72B-Instruct"),
        ("deepseek", "deepseek-ai/DeepSeek-VL2"),
        ("glm-vl", "zai-org/GLM-4.5V"),
        ("gemini-flash", "gemini-2.5-flash"),
        ("locale", "Qwen/Qwen2.5-VL-7B-Instruct"),
    ],
)
def test_openai_compat_vision_presets(provider, modello_atteso):
    catturata: dict = {}

    def handler(req: httpx.Request) -> httpx.Response:
        catturata["url"] = str(req.url)
        catturata["body"] = json.loads(req.content)
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(
                                [
                                    {
                                        "nome": "Olio Extra Vergine",
                                        "marca": "Monini",
                                        "formato": "1 l",
                                        "prezzo": 7.99,
                                        "confidenza": 0.96,
                                    }
                                ]
                            )
                        }
                    }
                ]
            },
        )

    client = httpx.Client(transport=httpx.MockTransport(handler))
    estrattore = crea_estrattore(provider, api_key="test-key", client=client)
    assert isinstance(estrattore, EstrattoreOpenAICompat)
    assert estrattore.modello == modello_atteso

    ris = estrattore.estrai(_pagina())
    assert catturata["url"].endswith("/chat/completions")
    assert catturata["body"]["model"] == modello_atteso
    user_content = catturata["body"]["messages"][1]["content"]
    assert isinstance(user_content, list)
    assert any(p.get("type") == "image_url" for p in user_content)
    assert len(ris.righe) == 1
    assert ris.righe[0].prezzo == Decimal("7.99")
    assert ris.provider == provider


def test_deepseek_chat_solo_testo_usa_testo_pdf():
    catturata: dict = {}

    def handler(req: httpx.Request) -> httpx.Response:
        catturata["body"] = json.loads(req.content)
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": '[{"nome": "Latte UHT", "formato": "1 l", "prezzo": "0,99"}]'
                        }
                    }
                ]
            },
        )

    client = httpx.Client(transport=httpx.MockTransport(handler))
    estrattore = crea_estrattore("deepseek", modello="deepseek-chat", api_key="k", client=client)
    ris = estrattore.estrai(_pagina(testo_pdf="Latte UHT 1 l € 0,99"))

    assert isinstance(catturata["body"]["messages"][1]["content"], str)
    assert len(ris.righe) == 1
    assert ris.righe[0].prezzo == Decimal("0.99")


def test_openai_compat_errore_http_solleva_errore_estrattore():
    def handler(req: httpx.Request) -> httpx.Response:
        return httpx.Response(429, text="rate limit")

    client = httpx.Client(transport=httpx.MockTransport(handler))
    estrattore = crea_estrattore("qwen-vl", api_key="k", client=client)
    with pytest.raises(ErroreEstrattore, match="429"):
        estrattore.estrai(_pagina())


def test_mineru_da_markdown_e_json_e_http():
    md = """
    | Prodotto | Prezzo |
    | --- | --- |
    | Barilla Spaghetti n.5 500 g | € 0,89 |
    Passata Mutti 700 g - € 1,19 (prima € 1,69) solo carta
    """
    righe = estrai_righe_da_markdown(md)
    assert len(righe) == 2
    assert righe[0].prezzo == Decimal("0.89")
    assert righe[0].formato == "500 g"
    assert righe[1].prezzo == Decimal("1.19")
    assert righe[1].prezzo_prima == Decimal("1.69")
    assert righe[1].solo_con_carta is True

    content_list = [
        {"page_idx": 0, "type": "table", "table_body": "<table><tr><td>Tonno Rio Mare 3 x 80 g</td><td>2,99 €</td></tr></table>"},
        {"page_idx": 1, "type": "text", "text": "Altra pagina € 9,99"},
    ]
    testo_p1 = estrai_testo_da_mineru_json(content_list, numero_pagina=1)
    assert "Tonno Rio Mare" in testo_p1
    assert "Altra pagina" not in testo_p1

    def mineru_handler(req: httpx.Request) -> httpx.Response:
        assert req.url.path == "/file_parse"
        return httpx.Response(200, json={"md_content": "| Mozzarella Santa Lucia 125 g | € 1,09 |"})

    m_client = httpx.Client(transport=httpx.MockTransport(mineru_handler))
    estrattore = crea_estrattore("mineru", client=m_client)
    assert isinstance(estrattore, EstrattoreMinerU)
    ris = estrattore.estrai(_pagina())
    assert len(ris.righe) == 1
    assert ris.righe[0].prezzo == Decimal("1.09")
    assert "mineru" in REGISTRO_ESTRATTORI


def test_mineru_con_estrattore_testuale_economico():
    def llm_handler(req: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": '[{"nome": "Tonno", "marca": "Rio Mare", "formato": "3 x 80 g", "prezzo": 2.99, "confidenza": 0.93}]'
                        }
                    }
                ]
            },
        )

    llm = crea_estrattore(
        "deepseek",
        modello="deepseek-chat",
        api_key="k",
        client=httpx.Client(transport=httpx.MockTransport(llm_handler)),
    )
    mineru = EstrattoreMinerU(estrattore_testuale=llm)
    ris = mineru.da_output({"md_content": "Tonno Rio Mare 3 x 80 g € 2,99"}, pagina=_pagina())
    assert ris.provider == "mineru"
    assert "deepseek-chat" in ris.modello
    assert len(ris.righe) == 1
    assert ris.righe[0].marca == "Rio Mare"


def test_pdf_renderer_gestisce_dipendenze_mancanti(monkeypatch):
    monkeypatch.setitem(sys.modules, "pypdfium2", None)
    monkeypatch.setitem(sys.modules, "pdfplumber", None)
    with pytest.raises(DipendenzePdfMancanti, match="pypdfium2"):
        renderizza_pdf(b"%PDF-1.4 fake")


def test_pdf_renderer_con_mock_librerie(monkeypatch):
    class FakePil:
        size = (800, 1200)

        def save(self, buf: io.BytesIO, format: str = "PNG") -> None:
            buf.write(b"\x89PNG\r\n\x1a\nmock")

    class FakeBitmap:
        def to_pil(self) -> FakePil:
            return FakePil()

        def close(self) -> None: ...

    class FakePage:
        def render(self, scale: float = 1.0) -> FakeBitmap:
            return FakeBitmap()

        def get_size(self) -> tuple[float, float]:
            return (288.0, 432.0)

        def close(self) -> None: ...

    class FakePdfDoc:
        def __init__(self, data: bytes) -> None:
            self._pages = [FakePage()]

        def __len__(self) -> int:
            return 1

        def __getitem__(self, idx: int) -> FakePage:
            return self._pages[idx]

        def close(self) -> None: ...

    class FakePlumberPage:
        def extract_text(self) -> str:
            return "  Barilla Spaghetti 500 g € 0,89  "

    class FakePlumberDoc:
        pages = [FakePlumberPage()]

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

    fake_pdfium = SimpleNamespace(PdfDocument=FakePdfDoc)
    fake_plumber = SimpleNamespace(open=lambda bio: FakePlumberDoc())
    monkeypatch.setitem(sys.modules, "pypdfium2", fake_pdfium)
    monkeypatch.setitem(sys.modules, "pdfplumber", fake_plumber)

    pagine = renderizza_pdf(b"%PDF-1.4 fake", dpi=200)
    assert len(pagine) == 1
    assert pagine[0].numero == 1
    assert pagine[0].larghezza == 800
    assert pagine[0].altezza == 1200
    assert pagine[0].testo_pdf == "Barilla Spaghetti 500 g € 0,89"
    assert pagine[0].hash_immagine == hashlib.sha256(pagine[0].png_bytes).hexdigest()


@pytest.mark.parametrize(
    ("testo", "atteso"),
    [
        ("1,29 €", "1.29"),
        ("€ 1.299,50", "1299.50"),
        ("1,299.50", "1299.50"),
        ("1,29 al kg", "1.29"),
        (2.5, "2.5"),
        ("2 x 1,50", None),  # ambiguo: prima diventava 21,50
        ("1,29 €/500 g", None),  # prima diventava 1,29500
        ("-2,00", None),
        ("gratis", None),
        (float("nan"), None),
        (True, None),
    ],
)
def test_parsa_decimale(testo, atteso):
    assert parsa_decimale(testo) == (Decimal(atteso) if atteso else None)


def _estrai_con_risposta(contenuto: str, **scelta) -> list:
    risposta = {"choices": [{"message": {"content": contenuto}, **scelta}]}
    client = httpx.Client(transport=httpx.MockTransport(lambda _: httpx.Response(200, json=risposta)))
    return crea_estrattore("qwen-vl", api_key="k", client=client).estrai(_pagina()).righe


def test_risposta_illeggibile_o_troncata_non_sembra_una_pagina_vuota():
    assert _estrai_con_risposta("[]") == []  # pagina davvero senza offerte
    with pytest.raises(ErroreEstrattore, match="illeggibile"):
        _estrai_con_risposta("Mi dispiace, non riesco a leggere l'immagine.")
    with pytest.raises(ErroreEstrattore, match="illeggibile"):
        _estrai_con_risposta('{"errore": "immagine vuota"}')
    with pytest.raises(ErroreEstrattore, match="troncata"):
        _estrai_con_risposta('[{"nome": "Pasta", "prezzo": 1}]', finish_reason="length")


def test_mineru_distingue_prezzo_barrato_e_prezzo_al_kg():
    prima, al_kg = estrai_righe_da_markdown(
        "Biscotti 350 g prima € 2,99 ora € 1,99\nPasta Garofalo 500 g € 1,29 € 2,58/kg"
    )
    assert (prima.prezzo, prima.prezzo_prima) == (Decimal("1.99"), Decimal("2.99"))
    assert (al_kg.prezzo, al_kg.prezzo_prima, al_kg.prezzo_unitario) == (Decimal("1.29"), None, Decimal("2.58"))
