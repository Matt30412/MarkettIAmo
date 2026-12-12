"""Modelli dei dati che attraversano la pipeline.

Requisiti fissi del prodotto, imposti anche qui oltre che nel database:
- nessun campo immagine nelle offerte pubblicate (extra='forbid' rifiuta campi non previsti);
- url_fonte obbligatorio e https;
- il disclaimer fa parte di ogni risposta verso l'app (vedi PacchettoZona).
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, HttpUrl, field_validator, model_validator

MotivoSegnalazione = Literal["prezzo", "prodotto", "date", "carta_fedelta", "non_trovato", "link_fonte", "altro"]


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


class RigaLetta(BaseModel):
    """Una riga del volantino come la legge il modello (schema degli structured output)."""

    nome: str
    marca: str | None = None
    formato: str | None = None
    prezzo: Decimal = Field(gt=0)
    prezzo_prima: Decimal | None = Field(default=None, gt=0)
    prezzo_unitario: Decimal | None = Field(default=None, gt=0)
    solo_con_carta: bool = False
    valido_dal: date | None = None
    valido_al: date | None = None
    riquadro: list[int] | None = Field(default=None, min_length=4, max_length=4)
    incerto: bool = False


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
