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


class RobotsVieta(PermissionError):
    """robots.txt del sito non permette di leggere l'indirizzo richiesto."""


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
    # Data in cui sono stati letti i termini d'uso del sito: da aggiornare a ogni revisione.
    termini_letti_il: str | None = None

    def __init__(self, client: httpx.Client | None = None, pausa: float = PAUSA_SECONDI) -> None:
        self.client = client or httpx.Client(
            headers={"User-Agent": USER_AGENT}, timeout=30, follow_redirects=True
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

    def get(self, url: str) -> httpx.Response:
        if not self.permesso(url):
            raise RobotsVieta(url)
        attesa = self.pausa - (time.monotonic() - self._ultima_richiesta)
        if attesa > 0:
            time.sleep(attesa)
        risposta = self.client.get(url)
        self._ultima_richiesta = time.monotonic()
        risposta.raise_for_status()
        return risposta

    def scarica(self, volantino: VolantinoScoperto) -> bytes:
        if volantino.url_pdf is None:
            raise ValueError(f"volantino senza PDF: {volantino.url_fonte}")
        return self.get(str(volantino.url_pdf)).content
