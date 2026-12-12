from decimal import Decimal

import pytest

from pipeline.normalizza import quantita_da_formato, testo_normalizzato


@pytest.mark.parametrize(
    ("formato", "valore", "unita"),
    [
        ("500 g", "0.5", "kg"),
        ("6 x 1,5 l", "9", "l"),
        ("3 x 80 g", "0.24", "kg"),
        ("1 kg", "1", "kg"),
        ("75 cl", "0.75", "l"),
        ("6 uova", "6", "pz"),
        ("250gr", "0.25", "kg"),
    ],
)
def test_quantita_da_formato(formato, valore, unita):
    q = quantita_da_formato(formato)
    assert q is not None
    assert q.valore == Decimal(valore)
    assert q.unita == unita


@pytest.mark.parametrize("formato", ["", "confezione famiglia", "500 parsec"])
def test_formato_non_riconosciuto(formato):
    assert quantita_da_formato(formato) is None


def test_testo_normalizzato():
    assert testo_normalizzato("  Caffè  QUALITÀ Rossa®  ") == "caffe qualita rossa"
