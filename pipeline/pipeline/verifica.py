"""Sistema di verifica a 3 livelli sulle righe estratte dai volantini."""

from __future__ import annotations

from datetime import date
from difflib import SequenceMatcher
from typing import Literal

from .controlli import da_rivedere, esegui_controlli
from .estrattori.base import EstrattorePagina
from .modelli import (
    EsitoVerificaIncrociata,
    PaginaRenderizzata,
    RigaLetta,
    RigaVerificata,
    RisultatoEstrazione,
)
from .normalizza import quantita_da_formato, testo_normalizzato

SOGLIA_CONFIDENZA_DEFAULT = 0.85
SOGLIA_MATCH_PRODOTTO = 0.45


def _etichetta_prodotto(riga: RigaLetta) -> str:
    parti = [p for p in (riga.marca, riga.nome) if p]
    return testo_normalizzato(" ".join(parti))


def _similarita_prodotto(a: RigaLetta, b: RigaLetta) -> float:
    sa = _etichetta_prodotto(a)
    sb = _etichetta_prodotto(b)
    if not sa or not sb:
        return 0.0
    if sa == sb:
        return 1.0
    token_a = set(sa.split())
    token_b = set(sb.split())
    jaccard = len(token_a & token_b) / len(token_a | token_b) if (token_a or token_b) else 0.0
    seq = SequenceMatcher(None, sa, sb).ratio()
    return 0.5 * jaccard + 0.5 * seq


def _trova_riga_corrispondente(
    riga: RigaLetta,
    candidati: list[RigaLetta],
    soglia: float = SOGLIA_MATCH_PRODOTTO,
) -> RigaLetta | None:
    migliore: RigaLetta | None = None
    punteggio_max = 0.0
    for cand in candidati:
        score = _similarita_prodotto(riga, cand)
        if score > punteggio_max:
            punteggio_max = score
            migliore = cand
    if punteggio_max >= soglia:
        return migliore
    return None


def _formati_concordi(fmt_a: str | None, fmt_b: str | None) -> bool:
    if not fmt_a and not fmt_b:
        return True
    if not fmt_a or not fmt_b:
        return False
    qa = quantita_da_formato(fmt_a)
    qb = quantita_da_formato(fmt_b)
    if qa is not None and qb is not None:
        return qa == qb
    return testo_normalizzato(fmt_a) == testo_normalizzato(fmt_b)


def confronta_righe(
    riga_primaria: RigaLetta,
    righe_verificatore: list[RigaLetta],
    modello_verificatore: str,
    provider_verificatore: str | None = None,
) -> EsitoVerificaIncrociata:
    """Confronta una riga primaria con l'output di un secondo modello verificatore."""
    corrispondente = _trova_riga_corrispondente(riga_primaria, righe_verificatore)
    if corrispondente is None:
        return EsitoVerificaIncrociata(
            accordo_prezzo=False,
            accordo_formato=False,
            differenze=["riga non trovata dal modello verificatore"],
            modello_verificatore=modello_verificatore,
            provider_verificatore=provider_verificatore,
        )

    accordo_prezzo = riga_primaria.prezzo == corrispondente.prezzo
    accordo_formato = _formati_concordi(riga_primaria.formato, corrispondente.formato)
    differenze: list[str] = []
    if not accordo_prezzo:
        differenze.append(f"prezzo: {riga_primaria.prezzo} vs {corrispondente.prezzo}")
    if not accordo_formato:
        differenze.append(
            f"formato: {riga_primaria.formato or 'assente'} vs {corrispondente.formato or 'assente'}"
        )

    return EsitoVerificaIncrociata(
        accordo_prezzo=accordo_prezzo,
        accordo_formato=accordo_formato,
        differenze=differenze,
        modello_verificatore=modello_verificatore,
        provider_verificatore=provider_verificatore,
        prezzo_verificatore=corrispondente.prezzo,
        formato_verificatore=corrispondente.formato,
    )


def verifica_pagina(
    pagina: PaginaRenderizzata,
    estrazione: RisultatoEstrazione,
    *,
    verificatore: EstrattorePagina | None = None,
    dal: date | None = None,
    al: date | None = None,
    soglia_confidenza: float = SOGLIA_CONFIDENZA_DEFAULT,
) -> list[RigaVerificata]:
    """Applica il sistema di verifica a 3 livelli alle righe estratte di una pagina.

    Livello 1: controlli deterministici + cross-check sul `testo_pdf`.
    Livello 2: se una riga fallisce un controllo o ha `confidenza < soglia_confidenza`
               ed è fornito `verificatore`, riesegue sulla pagina e confronta prezzo/formato.
    Livello 3: assegna `stato = 'da_rivedere'` per check falliti o disaccordo tra modelli,
               altrimenti `'da_controllare'`.
    """
    esiti_per_riga: list[dict[str, bool | None]] = []
    serve_secondo_modello = False

    for riga in estrazione.righe:
        esiti = esegui_controlli(riga, dal=dal, al=al, testo_pdf=pagina.testo_pdf)
        esiti_per_riga.append(esiti)
        bassa_confidenza = riga.confidenza is not None and riga.confidenza < soglia_confidenza
        if da_rivedere(esiti) or bassa_confidenza:
            serve_secondo_modello = True

    risultato_secondario: RisultatoEstrazione | None = None
    if serve_secondo_modello and verificatore is not None and estrazione.righe:
        risultato_secondario = verificatore.estrai(pagina)

    verificate: list[RigaVerificata] = []
    for riga, esiti in zip(estrazione.righe, esiti_per_riga, strict=True):
        bassa_confidenza = riga.confidenza is not None and riga.confidenza < soglia_confidenza
        verifica_sec: EsitoVerificaIncrociata | None = None

        if risultato_secondario is not None and (da_rivedere(esiti) or bassa_confidenza):
            verifica_sec = confronta_righe(
                riga,
                risultato_secondario.righe,
                modello_verificatore=risultato_secondario.modello,
                provider_verificatore=risultato_secondario.provider,
            )

        disaccordo = verifica_sec is not None and (
            not verifica_sec.accordo_prezzo or not verifica_sec.accordo_formato
        )
        stato: Literal["da_controllare", "da_rivedere"] = (
            "da_rivedere" if (da_rivedere(esiti) or disaccordo) else "da_controllare"
        )

        verificate.append(
            RigaVerificata(
                riga=riga,
                provider=estrazione.provider,
                modello=estrazione.modello,
                controlli=esiti,
                stato=stato,
                confidenza=riga.confidenza,
                verifica_secondaria=verifica_sec,
            )
        )

    return verificate
