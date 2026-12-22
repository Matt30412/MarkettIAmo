from pipeline.stati import MAX_TENTATIVI, Stato, dopo_errore


def test_errori_ripetuti_fermano_il_volantino():
    s, t = Stato.SCOPERTO, 0
    for _ in range(MAX_TENTATIVI - 1):
        s, t = dopo_errore(s, t)
        assert s == Stato.SCOPERTO
    s, t = dopo_errore(s, t)
    assert s == Stato.ERRORE and t == MAX_TENTATIVI
