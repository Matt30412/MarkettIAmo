"""Modelli dei dati che attraversano la pipeline.

Le regole sulle offerte pubblicate (nessuna immagine, url_fonte https obbligatorio, disclaimer)
le garantisce il database: vedi supabase/README.md.
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, Field, HttpUrl, field_validator


def _solo_https(url: HttpUrl | None) -> HttpUrl | None:
    if url is not None and url.scheme != "https":
        raise ValueError("il link deve essere https")
    return url


class VolantinoScoperto(BaseModel):
    """Un volantino trovato da un connettore sul sito ufficiale della catena."""

    catena_id: str
    titolo: str | None = None
    url_fonte: HttpUrl  # pagina ufficiale del volantino: sarà il link mostrato nell'app
    url_pdf: HttpUrl | None = None
    zona: str | None = None
    valido_dal: date | None = None
    valido_al: date | None = None

    _https = field_validator("url_fonte", "url_pdf")(_solo_https)


class PaginaRenderizzata(BaseModel):
    """Singola pagina di un volantino renderizzata in PNG + eventuale testo nativo PDF."""

    numero: int = Field(ge=1)
    png_bytes: bytes
    hash_immagine: str = Field(min_length=64, max_length=64)
    testo_pdf: str | None = None
    larghezza: int | None = Field(default=None, ge=1)
    altezza: int | None = Field(default=None, ge=1)


class RigaLetta(BaseModel):
    """Una riga del volantino come la legge il modello (schema degli structured output)."""

    nome: str
    marca: str | None = None
    formato: str | None = None
    prezzo: Decimal = Field(gt=0)
    prezzo_prima: Decimal | None = Field(default=None, gt=0)
    prezzo_unitario: Decimal | None = Field(default=None, gt=0)
    solo_con_carta: bool = False
    condizioni: str | None = None
    valido_dal: date | None = None
    valido_al: date | None = None
    riquadro: list[int] | None = Field(default=None, min_length=4, max_length=4)
    incerto: bool = False
    confidenza: float | None = Field(default=None, ge=0.0, le=1.0)


class RisultatoEstrazione(BaseModel):
    """Output di un estrattore su una singola pagina del volantino."""

    provider: str
    modello: str
    righe: list[RigaLetta] = Field(default_factory=list)
    dati_grezzi: dict[str, Any] | list[Any] | str | None = None
    latenza_ms: int | None = Field(default=None, ge=0)


class EsitoVerificaIncrociata(BaseModel):
    """Confronto tra modello primario e secondo modello verificatore su una riga."""

    accordo_prezzo: bool
    accordo_formato: bool
    differenze: list[str] = Field(default_factory=list)
    modello_verificatore: str
    provider_verificatore: str | None = None
    prezzo_verificatore: Decimal | None = None
    formato_verificatore: str | None = None


class RigaVerificata(BaseModel):
    """Riga dopo i controlli automatici ed eventuale verifica incrociata, pronta per staging."""

    riga: RigaLetta
    provider: str
    modello: str
    controlli: dict[str, bool | None]
    stato: Literal["da_controllare", "da_rivedere"]
    confidenza: float | None = Field(default=None, ge=0.0, le=1.0)
    verifica_secondaria: EsitoVerificaIncrociata | None = None
