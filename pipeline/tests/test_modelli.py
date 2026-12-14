from datetime import date

import pytest
from pydantic import ValidationError

from pipeline.modelli import OffertaPubblica, RigaLetta, Segnalazione

BASE = dict(
    id=1, catena_id="crai", prodotto_id=1, descrizione="Barilla Spaghetti n.5 500 g",
    prezzo="0.89", prezzo_prima="1.29", solo_con_carta=False,
    valida_dal=date(2026, 12, 5), valida_al=date(2026, 12, 15),
    url_fonte="https://crai.it/negozi-e-volantini/6240-crai-extra-flli-scotto",
)


def test_offerta_valida():
    assert str(OffertaPubblica(**BASE).url_fonte).startswith("https://")


def test_offerta_senza_fonte_rifiutata():
    dati = {k: v for k, v in BASE.items() if k != "url_fonte"}
    with pytest.raises(ValidationError):
        OffertaPubblica(**dati)


def test_fonte_non_https_rifiutata():
    with pytest.raises(ValidationError):
        OffertaPubblica(**(BASE | {"url_fonte": "http://crai.it/volantino"}))


def test_offerta_con_immagine_rifiutata():
    with pytest.raises(ValidationError):
        OffertaPubblica(**(BASE | {"immagine": "https://example.com/foto.jpg"}))


def test_prezzo_barrato_minore_rifiutato():
    with pytest.raises(ValidationError):
        OffertaPubblica(**(BASE | {"prezzo_prima": "0.50"}))


def test_segnalazione():
    assert Segnalazione(offerta_id=1, motivo="prezzo", prezzo_visto="0.99").motivo == "prezzo"
    with pytest.raises(ValidationError):
        Segnalazione(offerta_id=1, motivo="non mi piace")


def test_offerta_origine_e_riga_estesa():
    offerta = OffertaPubblica(**(BASE | {"origine": "partner_api", "negozio_id": 42}))
    assert offerta.origine == "partner_api"
    assert offerta.negozio_id == 42

    with pytest.raises(ValidationError):
        OffertaPubblica(**(BASE | {"origine": "sconosciuta"}))

    riga = RigaLetta(nome="Pasta", prezzo="1.29", confidenza=0.92, condizioni="max 3 pezzi")
    assert riga.confidenza == 0.92
    assert riga.condizioni == "max 3 pezzi"
    with pytest.raises(ValidationError):
        RigaLetta(nome="Pasta", prezzo="1.29", confidenza=1.5)
