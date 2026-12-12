import pytest

from pipeline.stati import MAX_TENTATIVI, Stato, TransizioneNonValida, avanza, dopo_errore


def test_percorso_completo():
    s, passi = Stato.SCOPERTO, [Stato.SCOPERTO]
    while s != Stato.PUBBLICATO:
        s = avanza(s)
        passi.append(s)
    assert len(passi) == 8


def test_nessun_passo_dopo_pubblicato_o_errore():
    for s in (Stato.PUBBLICATO, Stato.ERRORE):
        with pytest.raises(TransizioneNonValida):
            avanza(s)


def test_errori_ripetuti_fermano_il_volantino():
    s, t = Stato.SCARICATO, 0
    for _ in range(MAX_TENTATIVI - 1):
        s, t = dopo_errore(s, t)
        assert s == Stato.SCARICATO
    s, t = dopo_errore(s, t)
    assert s == Stato.ERRORE and t == MAX_TENTATIVI
