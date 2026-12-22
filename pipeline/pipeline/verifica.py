"""Sistema di verifica a 3 livelli sulle righe estratte dai volantini."""

from __future__ import annotations

import logging
from datetime import date
from difflib import SequenceMatcher

from .controlli import da_rivedere, esegui_controlli
from .estrattori.base import ErroreEstrattore, EstrattorePagina
from .modelli import (
    EsitoVerificaIncrociata,
    PaginaRenderizzata,
    RigaLetta,
    RigaVerificata,
    RisultatoEstrazione,
)
from .normalizza import quantita_da_formato, testo_normalizzato

log = logging.getLogger(__name__)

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
    jaccard = len(token_a & token_b) / len(token_a | token_b)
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
    Livello 3: `stato = 'da_rivedere'` se un controllo è fallito, se i due modelli non sono
               d'accordo o se una riga dubbia non ha avuto una seconda lettura; altrimenti
               `'da_controllare'`.
    """
    valutate: list[tuple[RigaLetta, dict[str, bool | None], bool]] = []
    for riga in estrazione.righe:
        esiti = esegui_controlli(riga, dal=dal, al=al, testo_pdf=pagina.testo_pdf)
        bassa_confidenza = riga.confidenza is not None and riga.confidenza < soglia_confidenza
        valutate.append((riga, esiti, da_rivedere(esiti) or bassa_confidenza))

    secondaria: RisultatoEstrazione | None = None
    if verificatore is not None and any(dubbia for *_, dubbia in valutate):
        try:
            secondaria = verificatore.estrai(pagina)
        except ErroreEstrattore as exc:
            # La prima lettura resta buona: senza conferma, le righe dubbie vanno a una persona.
            log.warning("verificatore non disponibile per la pagina %s: %s", pagina.numero, exc)

    verificate: list[RigaVerificata] = []
    for riga, esiti, dubbia in valutate:
        verifica_sec: EsitoVerificaIncrociata | None = None
        if dubbia and secondaria is not None:
            verifica_sec = confronta_righe(
                riga,
                secondaria.righe,
                modello_verificatore=secondaria.modello,
                provider_verificatore=secondaria.provider,
            )
        confermata = verifica_sec is not None and verifica_sec.accordo_prezzo and verifica_sec.accordo_formato
        verificate.append(
            RigaVerificata(
                riga=riga,
                provider=estrazione.provider,
                modello=estrazione.modello,
                controlli=esiti,
                stato="da_rivedere" if da_rivedere(esiti) or (dubbia and not confermata) else "da_controllare",
                confidenza=riga.confidenza,
                verifica_secondaria=verifica_sec,
            )
        )
    return verificate
