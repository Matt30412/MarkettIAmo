"""Interfaccia comune, prompt e parser JSON robusto per gli estrattori di volantini."""

from __future__ import annotations

import json
import logging
import re
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from typing import Any, Protocol, runtime_checkable

from pydantic import ValidationError

from ..modelli import PaginaRenderizzata, RigaLetta, RisultatoEstrazione

log = logging.getLogger(__name__)

PROMPT_SISTEMA_VOLANTINO = """Sei un sistema specializzato nell'estrazione strutturata di offerte da volantini di supermercati italiani.
Restituisci ESCLUSIVAMENTE un array JSON valido (senza testo aggiuntivo, senza commenti, senza markdown se non richiesto).
Ogni elemento dell'array rappresenta una singola offerta e deve avere questa struttura:
{
  "nome": "nome prodotto senza marca se possibile (stringa obbligatoria)",
  "marca": "marca del prodotto o null",
  "formato": "peso/volume/pezzi es. '500 g', '6 x 1,5 l', '75 cl' o null",
  "prezzo": 1.29,
  "prezzo_prima": 1.89,
  "prezzo_unitario": 2.58,
  "solo_con_carta": false,
  "condizioni": "es. 'max 3 pezzi', 'dal 2° pezzo' o null",
  "valido_dal": "YYYY-MM-DD o null",
  "valido_al": "YYYY-MM-DD o null",
  "riquadro": [x, y, larghezza, altezza],
  "incerto": false,
  "confidenza": 0.95
}
Regole:
- Usa il punto decimale nei numeri JSON (es. 1.29, mai 1,29).
- Se un campo non è leggibile o non è presente, usa null (per solo_con_carta e incerto usa false).
- Imposta "incerto": true e "confidenza" < 0.85 se prezzo, formato o testo sono sfocati o ambigui.
- Se nella pagina non ci sono offerte, restituisci [].
"""

_RE_FENCE = re.compile(r"```(?:json)?\s*(.*?)\s*```", re.DOTALL | re.IGNORECASE)
_RE_NUMERO = re.compile(r"-?\d+(?:[.,]\d+)*")
_RE_PERCENTUALE = re.compile(r"^\s*(\d+(?:[.,]\d+)?)\s*%\s*$")


class ErroreEstrattore(RuntimeError):
    """Errore durante la chiamata a un provider di estrazione."""


@runtime_checkable
class EstrattorePagina(Protocol):
    """Contratto per ogni estrattore di offerte da una pagina di volantino."""

    provider: str
    modello: str

    def estrai(self, pagina: PaginaRenderizzata) -> RisultatoEstrazione: ...

    def close(self) -> None: ...


def costruisci_prompt_pagina(pagina: PaginaRenderizzata) -> str:
    """Costruisce il prompt utente per una pagina, includendo eventuale testo nativo PDF."""
    parti = [
        f"Estrai tutte le offerte presenti nella pagina {pagina.numero} del volantino in formato JSON array."
    ]
    if pagina.testo_pdf:
        testo_troncato = pagina.testo_pdf[:6000]
        parti.append(
            "Testo nativo estratto dal PDF (usalo come riferimento incrociato per prezzi e formati, "
            "ma verifica sempre sull'immagine):\n"
            f"---\n{testo_troncato}\n---"
        )
    return "\n\n".join(parti)


def _pulisci_code_fences(testo: str) -> str:
    testo = testo.strip()
    m = _RE_FENCE.search(testo)
    if m:
        return m.group(1).strip()
    return testo


def _estrai_blocco_json(testo: str) -> Any:
    pulito = _pulisci_code_fences(testo)
    try:
        return json.loads(pulito)
    except json.JSONDecodeError:
        pass

    # Prova a estrarre il primo array [...] o oggetto {...} bilanciato
    for apertura, chiusura in (("[", "]"), ("{", "}")):
        inizio = pulito.find(apertura)
        fine = pulito.rfind(chiusura)
        if inizio != -1 and fine > inizio:
            frammento = pulito[inizio : fine + 1]
            try:
                return json.loads(frammento)
            except json.JSONDecodeError:
                continue
    raise ValueError("Impossibile decodificare JSON valido dalla risposta del modello")


def parsa_decimale(valore: Any) -> Decimal | None:
    """Prezzo positivo da un numero o da un testo italiano o inglese ("1,29 €", "1.299,50", "1,299.50").

    Nel testo ci deve essere UN solo numero: "2 x 1,50" o "1,29 €/500 g" sono ambigui e danno None,
    invece di un prezzo inventato incollando le cifre.
    """
    if isinstance(valore, bool) or not isinstance(valore, (int, float, str, Decimal)):
        return None
    testo = str(valore)
    if isinstance(valore, str):
        numeri = _RE_NUMERO.findall(testo)
        if len(numeri) != 1:
            return None
        testo = numeri[0]
        if "," in testo and "." in testo:
            migliaia = "." if testo.rfind(",") > testo.rfind(".") else ","
            testo = testo.replace(migliaia, "")
        testo = testo.replace(",", ".")
    try:
        d = Decimal(testo)
    except InvalidOperation:
        return None
    return d if d.is_finite() and d > 0 else None


def _parsa_bool(valore: Any) -> bool:
    if isinstance(valore, bool):
        return valore
    if isinstance(valore, (int, float)):
        return bool(valore)
    if isinstance(valore, str):
        return valore.strip().lower() in {"true", "1", "si", "sì", "yes", "vero"}
    return False


def _parsa_data(valore: Any) -> date | None:
    if isinstance(valore, date) and not isinstance(valore, datetime):
        return valore
    if not isinstance(valore, str):
        return None
    s = valore.strip()
    if not s:
        return None
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y"):
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            continue
    return None


def _parsa_riquadro(valore: Any) -> list[int] | None:
    if not isinstance(valore, (list, tuple)) or len(valore) != 4:
        return None
    try:
        return [round(float(x)) for x in valore]
    except (TypeError, ValueError, OverflowError):
        return None


def _parsa_confidenza(valore: Any) -> float | None:
    if valore is None or isinstance(valore, bool):
        return None
    if isinstance(valore, str):
        m = _RE_PERCENTUALE.match(valore)
        if m:
            valore = float(m.group(1).replace(",", ".")) / 100.0
        else:
            valore = valore.strip().replace(",", ".")
    try:
        f = float(valore)
    except (TypeError, ValueError):
        return None
    if 0.0 <= f <= 1.0:
        return round(f, 3)
    if 1.0 < f <= 100.0:
        return round(f / 100.0, 3)
    return None


def _normalizza_elemento_grezzo(item: dict[str, Any]) -> RigaLetta | None:
    nome_raw = item.get("nome")
    if not isinstance(nome_raw, str) or not nome_raw.strip():
        return None

    prezzo = parsa_decimale(item.get("prezzo"))
    if prezzo is None:
        return None

    def _str_opzionale(chiave: str) -> str | None:
        v = item.get(chiave)
        if isinstance(v, str):
            v = v.strip()
            return v or None
        return None

    try:
        return RigaLetta(
            nome=nome_raw.strip(),
            marca=_str_opzionale("marca"),
            formato=_str_opzionale("formato"),
            prezzo=prezzo,
            prezzo_prima=parsa_decimale(item.get("prezzo_prima")),
            prezzo_unitario=parsa_decimale(item.get("prezzo_unitario")),
            solo_con_carta=_parsa_bool(item.get("solo_con_carta")),
            condizioni=_str_opzionale("condizioni"),
            valido_dal=_parsa_data(item.get("valido_dal")),
            valido_al=_parsa_data(item.get("valido_al")),
            riquadro=_parsa_riquadro(item.get("riquadro")),
            incerto=_parsa_bool(item.get("incerto")),
            confidenza=_parsa_confidenza(item.get("confidenza")),
        )
    except ValidationError:
        return None


def parsa_righe_json(testo: str) -> tuple[list[RigaLetta], list[dict[str, Any]]]:
    """Parsa la risposta testuale di un LLM in `(righe_valide, elementi_grezzi)`.

    Scarta singole righe malformate senza far fallire l'intera pagina. Se però la risposta non è
    JSON solleva ValueError: "non ho capito" non deve sembrare "pagina senza offerte".
    """
    dati = _estrai_blocco_json(testo)

    if isinstance(dati, dict):
        for chiave in ("righe", "offerte", "items", "products", "data"):
            if isinstance(dati.get(chiave), list):
                dati = dati[chiave]
                break
        else:
            if "nome" not in dati:
                raise ValueError("Il JSON del modello non contiene un elenco di offerte")
            dati = [dati]
    if not isinstance(dati, list):
        raise ValueError("Il JSON del modello non è un elenco di offerte")

    righe: list[RigaLetta] = []
    grezzi: list[dict[str, Any]] = []
    for elem in dati:
        if not isinstance(elem, dict):
            continue
        grezzi.append(elem)
        riga = _normalizza_elemento_grezzo(elem)
        if riga is not None:
            righe.append(riga)
    if len(righe) < len(grezzi):
        log.warning("%d offerte su %d scartate: nome o prezzo non leggibili", len(grezzi) - len(righe), len(grezzi))
    return righe, grezzi
