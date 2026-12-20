"""Modelli dei dati che attraversano la pipeline.

Requisiti fissi del prodotto, imposti anche qui oltre che nel database:
- nessun campo immagine nelle offerte pubblicate (extra='forbid' rifiuta campi non previsti);
- url_fonte obbligatorio e https;
- il disclaimer fa parte di ogni risposta verso l'app (vedi PacchettoZona).
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, HttpUrl, field_validator, model_validator

MotivoSegnalazione = Literal["prezzo", "prodotto", "date", "carta_fedelta", "non_trovato", "link_fonte", "altro"]
OrigineOfferta = Literal["volantino", "partner_api", "manuale"]
StatoRigaEstratta = Literal["da_controllare", "da_rivedere", "approvata", "scartata"]


def _solo_https(url: HttpUrl) -> HttpUrl:
    if url.scheme != "https":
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

    _https = field_validator("url_fonte")(_solo_https)
    _pdf_https = field_validator("url_pdf")(lambda u: u if u is None else _solo_https(u))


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


class OffertaPubblica(BaseModel):
    """Un'offerta come la vede l'app. Nessuna immagine, sempre la fonte."""

    model_config = ConfigDict(extra="forbid")

    id: int
    catena_id: str
    prodotto_id: int
    descrizione: str
    prezzo: Decimal = Field(gt=0)
    prezzo_prima: Decimal | None = None
    solo_con_carta: bool
    condizioni: str | None = None
    valida_dal: date
    valida_al: date
    url_fonte: HttpUrl
    pagina_volantino: int | None = None
    origine: OrigineOfferta = "volantino"
    negozio_id: int | None = None

    _https = field_validator("url_fonte")(_solo_https)

    @model_validator(mode="after")
    def _coerenza(self) -> OffertaPubblica:
        if self.valida_al < self.valida_dal:
            raise ValueError("valida_al precede valida_dal")
        if self.prezzo_prima is not None and self.prezzo_prima <= self.prezzo:
            raise ValueError("il prezzo barrato deve essere maggiore del prezzo")
        return self


class Segnalazione(BaseModel):
    """Richiesta "Segnala errore" inviata dall'app."""

    offerta_id: int
    motivo: MotivoSegnalazione
    nota: str | None = Field(default=None, max_length=500)
    prezzo_visto: Decimal | None = Field(default=None, gt=0)
