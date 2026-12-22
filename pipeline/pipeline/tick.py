"""Avanzamento dei volantini su Supabase, un passo alla volta (ARCHITETTURA.md §5.1).

Pensato per girare da uno scheduler, anche con esecuzioni sovrapposte o interrotte a metà:
- ogni passo parte "prendendo" il volantino con un cambio di stato condizionato: se un'altra
  esecuzione l'ha già preso, si salta;
- un volantino rimasto fermo in uno stato intermedio (processo ucciso) torna al passo precedente;
- rileggere una pagina sostituisce le righe non ancora revisionate, non le duplica;
- gli errori non fermano gli altri volantini: si ritenta fino a MAX_TENTATIVI, poi serve una persona.
"""

from __future__ import annotations

import hashlib
import logging
from collections.abc import Callable, Mapping
from datetime import UTC, date, datetime, timedelta
from typing import Any

from .connettori import REGISTRO, Connettore
from .connettori.base import FonteNonAmmessa
from .estrattori import EstrattorePagina, crea_estrattore
from .modelli import PaginaRenderizzata
from .pdf_renderer import renderizza_pdf
from .stati import MAX_TENTATIVI, Stato, dopo_errore
from .supabase_client import ConflittoSupabase, SupabaseClient
from .verifica import verifica_pagina

log = logging.getLogger(__name__)

# Stato intermedio → da dove si riparte se l'esecuzione che lo stava lavorando è morta.
RIPARTENZA = {Stato.SCARICATO: Stato.SCOPERTO, Stato.IN_LETTURA: Stato.PAGINE_PRONTE}
FERMO_DOPO = timedelta(hours=2)
# Dopo tante pagine fallite il problema è il provider, non le pagine: inutile insistere.
MAX_PAGINE_FALLITE = 3


class DatiMancanti(ValueError):
    """Al volantino manca qualcosa senza cui non si può lavorare (PDF, connettore)."""


class PagineNonLette(RuntimeError):
    """Una o più pagine del volantino non sono state lette."""


# Errori che un nuovo tentativo non può risolvere: si va subito in errore.
ERRORI_DEFINITIVI = (DatiMancanti, FonteNonAmmessa, ConflittoSupabase)


def esegui_tick(
    db: SupabaseClient,
    *,
    provider: str = "qwen-vl",
    verificatore_provider: str | None = None,
    limite: int = 5,
    dpi: int = 200,
    connettori: Mapping[str, Callable[[], Connettore]] = REGISTRO,
    crea: Callable[[str], EstrattorePagina] = crea_estrattore,
) -> dict[str, int]:
    """Avanza di un passo i volantini in attesa. Restituisce quanti sono andati bene o male."""
    contatori = {"ripresi": 0, "scaricati": 0, "letti": 0, "errori": 0}
    contatori["ripresi"] = _riprendi_fermi(db, limite)
    _scarica_scoperti(db, contatori, limite=limite, dpi=dpi, connettori=connettori)

    pronti = db.ottieni_volantini_per_stato(Stato.PAGINE_PRONTE, limite=limite)
    if pronti:
        estrattore = crea(provider)
        verificatore = crea(verificatore_provider) if verificatore_provider else None
        try:
            for vol in pronti:
                _esegui_passo(
                    db, contatori, "letti", vol, Stato.PAGINE_PRONTE,
                    lambda v: _leggi_volantino(db, v, estrattore, verificatore),
                )
        finally:
            estrattore.close()
            if verificatore is not None:
                verificatore.close()
    return contatori


def _riprendi_fermi(db: SupabaseClient, limite: int) -> int:
    prima_di = datetime.now(UTC) - FERMO_DOPO
    ripresi = 0
    for intermedio, ripartenza in RIPARTENZA.items():
        for vol in db.ottieni_volantini_per_stato(intermedio, limite=limite, fermi_da_prima_di=prima_di):
            stato, tentativi = dopo_errore(ripartenza, int(vol.get("tentativi") or 0))
            ripresi += db.cambia_stato_volantino(
                int(vol["id"]), da=intermedio, a=stato, tentativi=tentativi,
                errore=f"esecuzione interrotta in stato {intermedio}",
            )
    return ripresi


def _scarica_scoperti(
    db: SupabaseClient,
    contatori: dict[str, int],
    *,
    limite: int,
    dpi: int,
    connettori: Mapping[str, Callable[[], Connettore]],
) -> None:
    """I PDF si scaricano SEMPRE tramite il connettore della catena: così valgono anche qui gli host
    ufficiali, robots.txt, le pause e il limite di dimensione."""
    aperti: dict[str, Connettore] = {}

    def connettore(catena_id: str) -> Connettore:
        if catena_id not in aperti:
            if catena_id not in connettori:
                raise DatiMancanti(f"nessun connettore per la catena {catena_id!r}")
            aperti[catena_id] = connettori[catena_id]()
        return aperti[catena_id]

    try:
        for vol in db.ottieni_volantini_per_stato(Stato.SCOPERTO, limite=limite):
            _esegui_passo(
                db, contatori, "scaricati", vol, Stato.SCOPERTO,
                lambda v: _scarica_volantino(db, v, connettore, dpi),
            )
    finally:
        for c in aperti.values():
            c.close()


def _esegui_passo(
    db: SupabaseClient,
    contatori: dict[str, int],
    riuscito: str,
    vol: dict[str, Any],
    stato: Stato,
    passo: Callable[[dict[str, Any]], bool],
) -> None:
    """Esegue `passo`; se fallisce riporta il volantino a `stato` (o in errore, finiti i tentativi)."""
    vol_id = int(vol["id"])
    try:
        if passo(vol):
            contatori[riuscito] += 1
    except Exception as exc:
        log.exception("volantino %s: passo da '%s' fallito", vol_id, stato)
        contatori["errori"] += 1
        nuovo, tentativi = dopo_errore(stato, int(vol.get("tentativi") or 0))
        if isinstance(exc, ERRORI_DEFINITIVI):
            nuovo, tentativi = Stato.ERRORE, max(tentativi, MAX_TENTATIVI)
        db.aggiorna_volantino(vol_id, stato=nuovo, tentativi=tentativi, errore=str(exc)[:500])


def _scarica_volantino(
    db: SupabaseClient, vol: dict[str, Any], connettore: Callable[[str], Connettore], dpi: int
) -> bool:
    """scoperto → scaricato → pagine_pronte. False se lo sta già lavorando un'altra esecuzione."""
    vol_id = int(vol["id"])
    url_pdf = vol.get("url_pdf")
    if not url_pdf:
        raise DatiMancanti("url_pdf mancante")
    pdf = connettore(str(vol.get("catena_id") or "")).scarica_pdf(url_pdf)
    hash_pdf = hashlib.sha256(pdf).hexdigest()
    try:
        preso = db.cambia_stato_volantino(
            vol_id, da=Stato.SCOPERTO, a=Stato.SCARICATO, hash_pdf=hash_pdf, errore=None
        )
    except ConflittoSupabase as exc:
        raise ConflittoSupabase("PDF identico a quello di un altro volantino già registrato per la stessa zona") from exc
    if not preso:
        return False

    for pag in renderizza_pdf(pdf, dpi=dpi):
        percorso = f"volantini/{vol_id}/pagina_{pag.numero:03d}.png"
        db.carica_immagine_pagina(percorso, pag.png_bytes)
        db.inserisci_pagina(
            vol_id, pag.numero, percorso, pag.hash_immagine, testo_pdf=pag.testo_pdf, upsert=True
        )
    return db.cambia_stato_volantino(vol_id, da=Stato.SCARICATO, a=Stato.PAGINE_PRONTE, tentativi=0)


def _leggi_volantino(
    db: SupabaseClient,
    vol: dict[str, Any],
    estrattore: EstrattorePagina,
    verificatore: EstrattorePagina | None,
) -> bool:
    """pagine_pronte → in_lettura → in_revisione. Le pagine già lette non si rileggono."""
    vol_id = int(vol["id"])
    if not db.cambia_stato_volantino(vol_id, da=Stato.PAGINE_PRONTE, a=Stato.IN_LETTURA, errore=None):
        return False
    pagine = db.ottieni_pagine_volantino(vol_id)
    if not pagine:
        raise PagineNonLette("il volantino non ha pagine da leggere")

    dal, al = _data(vol.get("valido_dal")), _data(vol.get("valido_al"))
    fallite: list[str] = []
    for riga in pagine:
        if riga.get("stato") == "letta":
            continue
        try:
            _leggi_pagina(db, riga, estrattore, verificatore, dal, al)
        except Exception as exc:
            log.exception("volantino %s: pagina %s non letta", vol_id, riga.get("numero"))
            fallite.append(f"pagina {riga.get('numero')}: {exc}")
            db.aggiorna_pagina(int(riga["id"]), stato="errore")
            if len(fallite) >= MAX_PAGINE_FALLITE:
                break
    if fallite:
        raise PagineNonLette("; ".join(fallite))
    # I controlli automatici (letto → controllato) girano insieme alla lettura di ogni pagina.
    return db.cambia_stato_volantino(vol_id, da=Stato.IN_LETTURA, a=Stato.IN_REVISIONE, tentativi=0)


def _leggi_pagina(
    db: SupabaseClient,
    riga: dict[str, Any],
    estrattore: EstrattorePagina,
    verificatore: EstrattorePagina | None,
    dal: date | None,
    al: date | None,
) -> None:
    pagina_id = int(riga["id"])
    db.aggiorna_pagina(pagina_id, stato="in_lettura")
    pagina = PaginaRenderizzata(
        numero=int(riga["numero"]),
        png_bytes=db.scarica_immagine_pagina(riga["percorso_immagine"]),
        hash_immagine=riga["hash_immagine"],
        testo_pdf=riga.get("testo_pdf"),
    )
    risultato = estrattore.estrai(pagina)
    verificate = verifica_pagina(pagina, risultato, verificatore=verificatore, dal=dal, al=al)
    db.sostituisci_righe_estratte(pagina_id, verificate)
    db.aggiorna_pagina(pagina_id, stato="letta")


def _data(valore: str | None) -> date | None:
    return date.fromisoformat(valore) if valore else None
