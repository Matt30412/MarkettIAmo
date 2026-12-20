from __future__ import annotations

import time
import urllib.robotparser
from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import ClassVar, Literal
from urllib.parse import urlsplit

import httpx

from ..modelli import VolantinoScoperto
from .geo import distanza_km

USER_AGENT = "SuperMarkettiamoBot/0.1 (+https://github.com/Matt30412/MarkettIAmo)"
PAUSA_SECONDI = 2.0
# Un volantino di 40 pagine pesa 10-30 MB: oltre questo limite non è un volantino.
MAX_BYTES_PDF = 60 * 1024 * 1024

StatoVerifica = Literal["verificato", "da_verificare"]


class RobotsVieta(PermissionError):
    """robots.txt del sito non permette di leggere l'indirizzo richiesto."""


class FonteNonAmmessa(PermissionError):
    """L'indirizzo non è https o non è su un host ufficiale della catena."""


class FileTroppoGrande(ValueError):
    """Il file supera MAX_BYTES_PDF."""


@dataclass(frozen=True)
class NegozioCatena:
    id_esterno: str
    nome: str
    indirizzo: str | None
    comune: str
    lat: float
    lng: float
    url_pagina: str | None = None


@dataclass(frozen=True)
class SchedaFonte:
    """Cosa sappiamo della fonte ufficiale di una catena (mostrato da `python -m pipeline connettori`)."""

    catena_id: str
    stato: StatoVerifica
    host_ammessi: frozenset[str]
    termini_letti_il: str | None
    note: str

    @property
    def pronto_per_produzione(self) -> bool:
        """Si può schedulare solo una fonte verificata di cui abbiamo letto i termini d'uso."""
        return self.stato == "verificato" and self.termini_letti_il is not None


class Connettore(ABC):
    """Un connettore per catena. Regole comuni in `connettori/__init__.py`."""

    catena_id: ClassVar[str]
    # Host da cui il connettore può leggere: SOLO i siti ufficiali della catena (o il fornitore
    # che la catena stessa usa per pubblicare i PDF, se linkato dal sito ufficiale).
    host_ammessi: ClassVar[frozenset[str]] = frozenset()
    # "verificato" = struttura del sito controllata a mano da una persona, con la data in `note`.
    stato_verifica: ClassVar[StatoVerifica] = "da_verificare"
    # Data in cui sono stati letti i termini d'uso del sito: da aggiornare a ogni revisione.
    termini_letti_il: ClassVar[str | None] = None
    note_fonte: ClassVar[str] = ""

    def __init__(self, client: httpx.Client | None = None, pausa: float = PAUSA_SECONDI) -> None:
        self.client = client or httpx.Client(
            headers={"User-Agent": USER_AGENT}, timeout=30, follow_redirects=True
        )
        self.pausa = pausa
        self._robots: dict[str, urllib.robotparser.RobotFileParser] = {}
        self._ultima_richiesta = 0.0

    @classmethod
    def scheda(cls) -> SchedaFonte:
        return SchedaFonte(
            catena_id=cls.catena_id,
            stato=cls.stato_verifica,
            host_ammessi=cls.host_ammessi,
            termini_letti_il=cls.termini_letti_il,
            note=cls.note_fonte,
        )

    # --- da implementare per ogni catena -------------------------------------------------
    @abstractmethod
    def scopri(self, negozi: list[NegozioCatena]) -> list[VolantinoScoperto]:
        """Elenca i volantini in corso per i negozi indicati."""

    def negozi(self) -> list[NegozioCatena]:
        """Anagrafica ufficiale dei negozi, se la catena la pubblica."""
        return []

    def negozi_vicini(self, lat: float, lng: float, raggio_km: float = 10) -> list[NegozioCatena]:
        return [n for n in self.negozi() if distanza_km(lat, lng, n.lat, n.lng) <= raggio_km]

    # --- utilità comuni -------------------------------------------------------------------
    def controlla_fonte(self, url: str) -> None:
        """Solo https e solo host ufficiali: un PDF linkato altrove non si scarica."""
        parti = urlsplit(url)
        host = (parti.hostname or "").lower()
        if parti.scheme != "https":
            raise FonteNonAmmessa(f"non https: {url}")
        # Nessun host dichiarato = nessuna fonte verificata: non si legge nulla.
        if host not in self.host_ammessi:
            raise FonteNonAmmessa(f"host non ufficiale per {self.catena_id}: {host}")

    def permesso(self, url: str) -> bool:
        parti = urlsplit(url)
        base = f"{parti.scheme}://{parti.netloc}"
        rp = self._robots.get(base)
        if rp is None:
            rp = urllib.robotparser.RobotFileParser()
            risposta = self.client.get(f"{base}/robots.txt")
            if risposta.status_code >= 400:
                rp.parse([])  # nessun robots.txt: tutto permesso
            else:
                rp.parse(risposta.text.splitlines())
            self._robots[base] = rp
        return rp.can_fetch(USER_AGENT, url)

    def _attendi_turno(self) -> None:
        attesa = self.pausa - (time.monotonic() - self._ultima_richiesta)
        if attesa > 0:
            time.sleep(attesa)

    def get(self, url: str) -> httpx.Response:
        self.controlla_fonte(url)
        if not self.permesso(url):
            raise RobotsVieta(url)
        self._attendi_turno()
        risposta = self.client.get(url)
        self._ultima_richiesta = time.monotonic()
        risposta.raise_for_status()
        return risposta

    def scarica_pdf(self, url: str, max_bytes: int = MAX_BYTES_PDF) -> bytes:
        """Scarica un PDF ufficiale in streaming, fermandosi oltre `max_bytes`."""
        self.controlla_fonte(url)
        if not self.permesso(url):
            raise RobotsVieta(url)
        self._attendi_turno()
        with self.client.stream("GET", url) as risposta:
            self._ultima_richiesta = time.monotonic()
            risposta.raise_for_status()
            # Dopo i redirect l'host finale deve essere ancora ufficiale.
            self.controlla_fonte(str(risposta.url))
            dichiarati = risposta.headers.get("content-length")
            if dichiarati and dichiarati.isdigit() and int(dichiarati) > max_bytes:
                raise FileTroppoGrande(f"{url}: {dichiarati} byte")
            parti: list[bytes] = []
            letti = 0
            for blocco in risposta.iter_bytes():
                letti += len(blocco)
                if letti > max_bytes:
                    raise FileTroppoGrande(f"{url}: oltre {max_bytes} byte")
                parti.append(blocco)
        contenuto = b"".join(parti)
        if not contenuto.startswith(b"%PDF-"):
            raise ValueError(f"{url}: il contenuto non è un PDF")
        return contenuto

    def scarica(self, volantino: VolantinoScoperto) -> bytes:
        if volantino.url_pdf is None:
            raise ValueError(f"volantino senza PDF: {volantino.url_fonte}")
        return self.scarica_pdf(str(volantino.url_pdf))
