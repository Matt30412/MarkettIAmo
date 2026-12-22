from __future__ import annotations

import time
import urllib.robotparser
from abc import ABC, abstractmethod
from collections.abc import Iterable
from dataclasses import dataclass
from typing import ClassVar, Literal
from urllib.parse import urljoin, urlsplit

import httpx

from ..modelli import VolantinoScoperto
from .geo import distanza_km

USER_AGENT = "SuperMarkettiamoBot/0.1 (+https://github.com/Matt30412/MarkettIAmo)"
PAUSA_SECONDI = 2.0
MAX_REDIRECT = 5
# Un volantino di 40 pagine pesa 10-30 MB: oltre questo limite non è un volantino.
MAX_BYTES_PDF = 60 * 1024 * 1024
MAX_BYTES_PAGINA = 10 * 1024 * 1024  # pagine HTML e JSON dei negozi
MAX_BYTES_ROBOTS = 512 * 1024  # RFC 9309: almeno 500 KiB

StatoVerifica = Literal["verificato", "da_verificare"]


class RobotsVieta(PermissionError):
    """robots.txt del sito non permette di leggere l'indirizzo richiesto."""


class FonteNonAmmessa(PermissionError):
    """L'indirizzo non è https o non è su un host ufficiale della catena."""


class FileTroppoGrande(ValueError):
    """La risposta supera il limite di dimensione."""


class NonUnPdf(ValueError):
    """Il file scaricato come volantino non è un PDF."""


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


def entro_raggio(
    negozi: Iterable[NegozioCatena], lat: float, lng: float, raggio_km: float
) -> list[NegozioCatena]:
    return [n for n in negozi if distanza_km(lat, lng, n.lat, n.lng) <= raggio_km]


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
        self._client_esterno = client is not None
        self.client = client or httpx.Client(headers={"User-Agent": USER_AGENT}, timeout=30)
        self.pausa = pausa
        self._robots: dict[str, urllib.robotparser.RobotFileParser] = {}
        self._ultima_richiesta: float | None = None

    def close(self) -> None:
        if not self._client_esterno:
            self.client.close()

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
        return entro_raggio(self.negozi(), lat, lng, raggio_km)

    # --- lettura dai siti ufficiali ---------------------------------------------------------
    def controlla_fonte(self, url: str) -> None:
        """Solo https (porta 443, senza credenziali) e solo host ufficiali."""
        try:
            parti = urlsplit(url)
            porta = parti.port
        except ValueError as exc:
            raise FonteNonAmmessa(f"indirizzo non valido: {url}") from exc
        if parti.scheme != "https" or parti.username or parti.password or porta not in (None, 443):
            raise FonteNonAmmessa(f"serve https sulla porta standard, senza credenziali: {url}")
        # Nessun host dichiarato = nessuna fonte verificata: non si legge nulla.
        host = (parti.hostname or "").lower()
        if host not in self.host_ammessi:
            raise FonteNonAmmessa(f"host non ufficiale per {self.catena_id}: {host}")

    def permesso(self, url: str) -> bool:
        """robots.txt permette di leggere `url`? Il file si scarica una volta per host."""
        base = f"https://{urlsplit(url).netloc.lower()}"
        if base not in self._robots:
            self._robots[base] = self._leggi_robots(base)
        return self._robots[base].can_fetch(USER_AGENT, url)

    def _leggi_robots(self, base: str) -> urllib.robotparser.RobotFileParser:
        robots = urllib.robotparser.RobotFileParser()
        try:
            stato, _, corpo = self._scarica(f"{base}/robots.txt", MAX_BYTES_ROBOTS, con_robots=False)
        except FonteNonAmmessa:
            stato, corpo = 503, b""  # rimanda fuori dai siti ufficiali: nel dubbio non si legge
        if stato >= 500:
            robots.disallow_all = True  # RFC 9309: server in errore = non si legge niente
        elif stato >= 400:
            robots.parse([])  # nessun robots.txt: tutto permesso
        else:
            robots.parse(corpo.decode("utf-8", "replace").splitlines())
        return robots

    def _attendi_turno(self) -> None:
        if self._ultima_richiesta is None:
            return
        attesa = self.pausa - (time.monotonic() - self._ultima_richiesta)
        if attesa > 0:
            time.sleep(attesa)

    def _scarica(
        self, url: str, max_bytes: int, *, con_robots: bool = True
    ) -> tuple[int, httpx.Headers, bytes]:
        """GET in streaming. I redirect si seguono a mano: ogni passo ripete tutti i controlli,
        così un link o un redirect non può far leggere alla pipeline un altro sito."""
        for _ in range(MAX_REDIRECT + 1):
            self.controlla_fonte(url)
            if con_robots and not self.permesso(url):
                raise RobotsVieta(url)
            self._attendi_turno()
            try:
                with self.client.stream("GET", url, follow_redirects=False) as risposta:
                    if risposta.is_redirect and "location" in risposta.headers:
                        url = urljoin(url, risposta.headers["location"])
                        continue
                    return risposta.status_code, risposta.headers, _leggi_corpo(risposta, url, max_bytes)
            finally:
                self._ultima_richiesta = time.monotonic()
        raise httpx.TooManyRedirects(f"troppi redirect: {url}")

    def get(self, url: str, max_bytes: int = MAX_BYTES_PAGINA) -> httpx.Response:
        stato, intestazioni, corpo = self._scarica(url, max_bytes)
        # Il corpo è già decompresso: queste intestazioni non lo descrivono più.
        utili = [(k, v) for k, v in intestazioni.items() if k not in ("content-encoding", "content-length")]
        risposta = httpx.Response(stato, headers=utili, content=corpo, request=httpx.Request("GET", url))
        risposta.raise_for_status()
        return risposta

    def scarica_pdf(self, url: str, max_bytes: int = MAX_BYTES_PDF) -> bytes:
        """Scarica un PDF ufficiale, fermandosi oltre `max_bytes`."""
        contenuto = self.get(url, max_bytes).content
        if not contenuto.startswith(b"%PDF-"):
            raise NonUnPdf(f"{url}: il contenuto non è un PDF")
        return contenuto


def _leggi_corpo(risposta: httpx.Response, url: str, max_bytes: int) -> bytes:
    dichiarati = risposta.headers.get("content-length", "")
    if dichiarati.isdigit() and int(dichiarati) > max_bytes:
        raise FileTroppoGrande(f"{url}: {dichiarati} byte")
    corpo = bytearray()
    for blocco in risposta.iter_bytes():
        corpo += blocco
        if len(corpo) > max_bytes:
            raise FileTroppoGrande(f"{url}: oltre {max_bytes} byte")
    return bytes(corpo)
