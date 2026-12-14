from datetime import date
from decimal import Decimal

from pipeline.controlli import da_rivedere, esegui_controlli
from pipeline.modelli import RigaLetta


def riga(**kw):
    base = dict(nome="Spaghetti n.5", marca="Barilla", formato="500 g", prezzo=Decimal("0.89"))
    return RigaLetta(**(base | kw))


def test_riga_corretta_passa():
    r = riga(prezzo_prima=Decimal("1.29"), prezzo_unitario=Decimal("1.78"))
    esiti = esegui_controlli(r, date(2026, 12, 5), date(2026, 12, 15))
    assert esiti["prezzo_unitario_coerente"] is True
    assert esiti["sconto_plausibile"] is True
    assert not da_rivedere(esiti)


def test_prezzo_unitario_incoerente_va_in_revisione():
    esiti = esegui_controlli(riga(prezzo_unitario=Decimal("3.50")))
    assert esiti["prezzo_unitario_coerente"] is False
    assert da_rivedere(esiti)


def test_prezzi_invertiti_o_sconto_assurdo():
    assert esegui_controlli(riga(prezzo_prima=Decimal("0.50")))["sconto_plausibile"] is False
    assert esegui_controlli(riga(prezzo_prima=Decimal("9.90")))["sconto_plausibile"] is False


def test_date_fuori_dal_volantino():
    r = riga(valido_dal=date(2025, 12, 5), valido_al=date(2025, 12, 15))
    assert esegui_controlli(r, date(2026, 12, 5), date(2026, 12, 15))["date_nel_volantino"] is False


def test_riga_incerta_va_in_revisione():
    assert da_rivedere(esegui_controlli(riga(incerto=True)))


def test_nuovi_controlli_prezzo_formato_e_testo_pdf():
    r = riga(prezzo=Decimal("0.89"), formato="500 g")
    esiti = esegui_controlli(r, testo_pdf="Offerta Barilla Spaghetti n.5 500 g € 0,89")
    assert esiti["prezzo_plausibile"] is True
    assert esiti["formato_riconosciuto"] is True
    assert esiti["prezzo_presente_nel_testo_pdf"] is True
    assert not da_rivedere(esiti)

    r_assurdo = riga(prezzo=Decimal("999.00"), formato="confezione mistero")
    esiti_bad = esegui_controlli(r_assurdo, testo_pdf="Offerta Barilla € 0,89")
    assert esiti_bad["prezzo_plausibile"] is False
    assert esiti_bad["formato_riconosciuto"] is False
    assert esiti_bad["prezzo_presente_nel_testo_pdf"] is False
    assert da_rivedere(esiti_bad)
