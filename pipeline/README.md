# Pipeline dei volantini

Python 3.12+. Legge i volantini dai **siti ufficiali delle catene** (mai dagli aggregatori), li trasforma in righe controllate e le prepara per la pubblicazione (vedi `ARCHITETTURA.md` §5).

```bash
cd pipeline
python -m venv .venv && . .venv/bin/activate
pip install -e '.[dev]'
pytest

# Prova reale sul primo connettore (Crai): negozi e volantini entro 10 km da Monte di Procida
python -m pipeline negozi crai
python -m pipeline scopri crai
```

| Modulo | Cosa fa | Stato |
| --- | --- | --- |
| `modelli.py` | Modelli Pydantic; `OffertaPubblica` rifiuta campi immagine e richiede `url_fonte` https | Pronto |
| `normalizza.py` | "6 x 1,5 l" → 9 l, testo normalizzato per gli alias | Pronto |
| `controlli.py` | Regole automatiche (prezzo al kg, sconto plausibile, date) | Pronto, da estendere |
| `stati.py` | Macchina a stati dei volantini | Pronto |
| `connettori/crai.py` | Anagrafica negozi (JSON pubblico) + link PDF del volantino per negozio | Pronto, da provare in produzione |
| Lettura con Claude, rendering PDF, scrittura su Supabase | | Prossimo passo |
