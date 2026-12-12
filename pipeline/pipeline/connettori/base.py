from __future__ import annotations

import time
import urllib.robotparser
from abc import ABC, abstractmethod
from dataclasses import dataclass
from urllib.parse import urlsplit

import httpx

from ..modelli import VolantinoScoperto

USER_AGENT = "SuperMarkettiamoBot/0.1 (+https://github.com/Matt30412/MarkettIAmo)"
PAUSA_SECONDI = 2.0
MAX_REDIRECT = 5
MAX_BYTE = 50 * 1024 * 1024  # 50 MB: nessun volantino reale è più grande
MAX_BYTE_ROBOTS = 512 * 1024  # RFC 9309: almeno 500 KiB


class RobotsVieta(PermissionError):
    """robots.txt del sito non permette di leggere l'indirizzo richiesto."""


class IndirizzoNonConsentito(PermissionError):
    """L'indirizzo non è https o non è su un dominio ufficiale della catena."""


class RispostaTroppoGrande(ValueError):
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


class Connettore(ABC):
    catena_id: str
    # Domini ufficiali della catena (sottodomini inclusi). Si scarica SOLO da qui, anche
    # dopo un redirect: un link nella pagina non può far leggere alla pipeline altri siti.
    domini: tuple[str, ...] = ()
    # Data in cui sono stati letti i termini d'uso del sito: da aggiornare a ogni revisione.
    termini_letti_il: str | None = None

    def __init__(self, client: httpx.Client | None = None, pausa: float = PAUSA_SECONDI) -> None:
        # I redirect si seguono a mano in get(), per controllare dominio e robots.txt a ogni passo.
        self.client = client or httpx.Client(
            headers={"User-Agent": USER_AGENT}, timeout=30, follow_redirects=False
        )
        self.pausa = pausa
        self._robots: dict[str, urllib.robotparser.RobotFileParser] = {}
        self._ultima_richiesta = 0.0

    # --- da implementare per ogni catena -------------------------------------------------
    @abstractmethod
    def scopri(self, negozi: list[NegozioCatena]) -> list[VolantinoScoperto]:
        """Elenca i volantini in corso per i negozi indicati."""

    def negozi(self) -> list[NegozioCatena]:
        """Anagrafica ufficiale dei negozi, se la catena la pubblica."""
        return []

    # --- utilità comuni -------------------------------------------------------------------
    def consentito(self, url: str) -> bool:
        parti = urlsplit(url)
        host = (parti.hostname or "").lower().rstrip(".")
        if parti.scheme != "https" or not host or parti.username or parti.password:
            return False
        if parti.port not in (None, 443):
            return False
        return any(host == d or host.endswith("." + d) for d in self.domini)

    def permesso(self, url: str) -> bool:
        parti = urlsplit(url)
        base = f"{parti.scheme}://{parti.netloc}"
        rp = self._robots.get(base)
        if rp is None:
            rp = urllib.robotparser.RobotFileParser()
            risposta = self.client.get(f"{base}/robots.txt", follow_redirects=True)
            if risposta.status_code >= 500:
                rp.disallow_all = True  # RFC 9309: server in errore = non si legge niente
            elif risposta.status_code >= 400:
                rp.parse([])  # nessun robots.txt: tutto permesso
            else:
                rp.parse(risposta.content[:MAX_BYTE_ROBOTS].decode("utf-8", "replace").splitlines())
            self._robots[base] = rp
        return rp.can_fetch(USER_AGENT, url)

    def _richiesta(self, url: str, max_byte: int) -> httpx.Response:
        if not self.consentito(url):
            raise IndirizzoNonConsentito(url)
        if not self.permesso(url):
            raise RobotsVieta(url)
        attesa = self.pausa - (time.monotonic() - self._ultima_richiesta)
        if attesa > 0:
            time.sleep(attesa)
        try:
            with self.client.stream("GET", url) as risposta:
                dichiarati = risposta.headers.get("content-length")
                if dichiarati and dichiarati.isdigit() and int(dichiarati) > max_byte:
                    raise RispostaTroppoGrande(f"{url}: {dichiarati} byte")
                corpo = bytearray()
                for blocco in risposta.iter_bytes():
                    corpo += blocco
                    if len(corpo) > max_byte:
                        raise RispostaTroppoGrande(f"{url}: oltre {max_byte} byte")
        finally:
            self._ultima_richiesta = time.monotonic()
        # risposta già letta: si ricostruisce con il corpo, così .text/.json() funzionano
        return httpx.Response(
            risposta.status_code, headers=risposta.headers, content=bytes(corpo), request=risposta.request
        )

    def get(self, url: str, max_byte: int = MAX_BYTE) -> httpx.Response:
        for _ in range(MAX_REDIRECT + 1):
            risposta = self._richiesta(url, max_byte)
            if risposta.is_redirect and "location" in risposta.headers:
                url = str(risposta.request.url.join(risposta.headers["location"]))
                continue
            risposta.raise_for_status()
            return risposta
        raise httpx.TooManyRedirects(f"troppi redirect: {url}", request=risposta.request)

    def scarica(self, volantino: VolantinoScoperto) -> bytes:
        if volantino.url_pdf is None:
            raise ValueError(f"volantino senza PDF: {volantino.url_fonte}")
        contenuto = self.get(str(volantino.url_pdf)).content
        if not contenuto.startswith(b"%PDF-"):
            raise NonUnPdf(str(volantino.url_pdf))
        return contenuto
