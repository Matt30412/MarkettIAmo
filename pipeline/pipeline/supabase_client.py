"""Client HTTPX sincrono verso Supabase PostgREST e Storage per lo staging della pipeline."""

from __future__ import annotations

import os
from datetime import date, datetime
from decimal import Decimal
from typing import Any

import httpx
from pydantic import HttpUrl

from .modelli import RigaVerificata, VolantinoScoperto
from .stati import Stato


class ErroreSupabase(RuntimeError):
    """Errore restituito dalle API REST o Storage di Supabase."""


class ConflittoSupabase(ErroreSupabase):
    """La scrittura viola un vincolo di unicità (HTTP 409): ripeterla non serve."""


def _serializza_valore(val: Any) -> Any:
    if isinstance(val, Stato):
        return val.value
    if isinstance(val, (date, datetime)):
        return val.isoformat()
    if isinstance(val, (Decimal, HttpUrl)):
        return str(val)
    return val


def _prima_riga(risposta: httpx.Response) -> dict[str, Any]:
    righe = risposta.json()
    if isinstance(righe, list):
        if not righe:
            raise ErroreSupabase("Supabase non ha restituito la riga scritta (id inesistente?)")
        return righe[0]
    return righe


class SupabaseClient:
    """Client HTTPX sincrono verso PostgREST (`/rest/v1`) e Storage (`/storage/v1`)."""

    def __init__(
        self,
        url: str | None = None,
        service_role_key: str | None = None,
        *,
        timeout: float = 30.0,
        client: httpx.Client | None = None,
    ) -> None:
        base = url or os.getenv("SUPABASE_URL")
        key = service_role_key or os.getenv("SUPABASE_SERVICE_ROLE_KEY")
        if not base or not key:
            raise ErroreSupabase(
                "Configurazione Supabase mancante: imposta SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY."
            )
        self.url = base.rstrip("/")
        self.service_role_key = key
        self._client_esterno = client is not None
        self._client = client or httpx.Client(timeout=timeout)

    def close(self) -> None:
        if not self._client_esterno:
            self._client.close()

    def _headers_base(self, extra: dict[str, str] | None = None) -> dict[str, str]:
        headers = {
            "apikey": self.service_role_key,
            "Authorization": f"Bearer {self.service_role_key}",
        }
        if extra:
            headers.update(extra)
        return headers

    def _esegui(self, metodo: str, percorso: str, **kwargs: Any) -> httpx.Response:
        extra_headers = kwargs.pop("headers", None)
        url = f"{self.url}{percorso}"
        try:
            risp = self._client.request(metodo, url, headers=self._headers_base(extra_headers), **kwargs)
            risp.raise_for_status()
            return risp
        except httpx.HTTPStatusError as exc:
            tipo = ConflittoSupabase if exc.response.status_code == 409 else ErroreSupabase
            raise tipo(
                f"Errore Supabase {exc.response.status_code} su {metodo} {percorso}: "
                f"{exc.response.text[:300]}"
            ) from exc
        except httpx.HTTPError as exc:
            raise ErroreSupabase(f"Errore rete Supabase su {metodo} {percorso}: {exc}") from exc

    def _aggiorna(self, tabella: str, filtri: dict[str, str], campi: dict[str, Any]) -> httpx.Response:
        return self._esegui(
            "PATCH",
            f"/rest/v1/{tabella}",
            params=filtri,
            json={k: _serializza_valore(v) for k, v in campi.items()},
            headers={"Prefer": "return=representation"},
        )

    # ------------------------------------------------------------------
    # Storage privato (bucket `volantini`)
    # ------------------------------------------------------------------

    def carica_immagine_pagina(
        self,
        percorso: str,
        png_bytes: bytes,
        *,
        bucket: str = "volantini",
        upsert: bool = True,
    ) -> str:
        """Carica il PNG della pagina nel bucket privato Supabase Storage."""
        chiave = percorso.lstrip("/")
        headers = {
            "Content-Type": "image/png",
            "x-upsert": "true" if upsert else "false",
        }
        self._esegui(
            "POST",
            f"/storage/v1/object/{bucket}/{chiave}",
            content=png_bytes,
            headers=headers,
        )
        return chiave

    def scarica_immagine_pagina(self, percorso: str, *, bucket: str = "volantini") -> bytes:
        """Scarica i byte PNG di una pagina dal bucket privato Supabase Storage."""
        chiave = percorso.lstrip("/")
        risp = self._esegui("GET", f"/storage/v1/object/{bucket}/{chiave}")
        return risp.content

    # ------------------------------------------------------------------
    # Tabella `volantini`
    # ------------------------------------------------------------------

    def inserisci_volantino(
        self,
        volantino: VolantinoScoperto,
        *,
        hash_pdf: str | None = None,
        stato: Stato = Stato.SCOPERTO,
        zona_volantino_id: int | None = None,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "catena_id": volantino.catena_id,
            "titolo": volantino.titolo,
            "url_fonte": str(volantino.url_fonte),
            "url_pdf": str(volantino.url_pdf) if volantino.url_pdf else None,
            "hash_pdf": hash_pdf,
            "valido_dal": volantino.valido_dal.isoformat() if volantino.valido_dal else None,
            "valido_al": volantino.valido_al.isoformat() if volantino.valido_al else None,
            "stato": stato.value,
        }
        if zona_volantino_id is not None:
            payload["zona_volantino_id"] = zona_volantino_id

        risp = self._esegui(
            "POST",
            "/rest/v1/volantini",
            json=payload,
            headers={"Prefer": "return=representation"},
        )
        return _prima_riga(risp)

    def aggiorna_volantino(self, volantino_id: int, **campi: Any) -> dict[str, Any]:
        return _prima_riga(self._aggiorna("volantini", {"id": f"eq.{volantino_id}"}, campi))

    def cambia_stato_volantino(self, volantino_id: int, *, da: Stato, a: Stato, **campi: Any) -> bool:
        """Passa da uno stato all'altro solo se il volantino è ancora in `da`.

        False = un'altra esecuzione è arrivata prima: il volantino non va toccato.
        """
        filtri = {"id": f"eq.{volantino_id}", "stato": f"eq.{da.value}"}
        return bool(self._aggiorna("volantini", filtri, {"stato": a, **campi}).json())

    def ottieni_volantini_per_stato(
        self, stato: Stato, *, limite: int = 20, fermi_da_prima_di: datetime | None = None
    ) -> list[dict[str, Any]]:
        params = {"stato": f"eq.{stato.value}", "order": "scoperto_il.asc", "limit": str(limite)}
        if fermi_da_prima_di is not None:
            params["aggiornato_il"] = f"lt.{fermi_da_prima_di.isoformat()}"
        risp = self._esegui("GET", "/rest/v1/volantini", params=params)
        return risp.json()

    # ------------------------------------------------------------------
    # Tabella `pagine`
    # ------------------------------------------------------------------

    def inserisci_pagina(
        self,
        volantino_id: int,
        numero: int,
        percorso_immagine: str,
        hash_immagine: str,
        *,
        testo_pdf: str | None = None,
        stato: str = "da_leggere",
        upsert: bool = False,
    ) -> dict[str, Any]:
        payload = {
            "volantino_id": volantino_id,
            "numero": numero,
            "percorso_immagine": percorso_immagine,
            "hash_immagine": hash_immagine,
            "testo_pdf": testo_pdf,
            "stato": stato,
        }
        prefer = "return=representation,resolution=merge-duplicates" if upsert else "return=representation"
        params = {"on_conflict": "volantino_id,numero"} if upsert else None
        risp = self._esegui(
            "POST",
            "/rest/v1/pagine",
            params=params,
            json=payload,
            headers={"Prefer": prefer},
        )
        return _prima_riga(risp)

    def aggiorna_pagina(self, pagina_id: int, **campi: Any) -> dict[str, Any]:
        return _prima_riga(self._aggiorna("pagine", {"id": f"eq.{pagina_id}"}, campi))

    def ottieni_pagine_volantino(self, volantino_id: int) -> list[dict[str, Any]]:
        risp = self._esegui(
            "GET",
            "/rest/v1/pagine",
            params={"volantino_id": f"eq.{volantino_id}", "order": "numero.asc"},
        )
        return risp.json()

    # ------------------------------------------------------------------
    # Tabella `righe_estratte`
    # ------------------------------------------------------------------

    @staticmethod
    def riga_verificata_a_record(pagina_id: int, rv: RigaVerificata) -> dict[str, Any]:
        riga = rv.riga
        return {
            "pagina_id": pagina_id,
            "dati": riga.model_dump(mode="json"),
            "nome_letto": riga.nome,
            "marca_letta": riga.marca,
            "formato_letto": riga.formato,
            "prezzo": str(riga.prezzo),
            "prezzo_prima": str(riga.prezzo_prima) if riga.prezzo_prima is not None else None,
            "prezzo_unitario_letto": (
                str(riga.prezzo_unitario) if riga.prezzo_unitario is not None else None
            ),
            "solo_con_carta": riga.solo_con_carta,
            "valido_dal": riga.valido_dal.isoformat() if riga.valido_dal else None,
            "valido_al": riga.valido_al.isoformat() if riga.valido_al else None,
            "riquadro": riga.riquadro,
            "modello": rv.modello,
            "provider": rv.provider,
            "confidenza": rv.confidenza,
            "controlli": rv.controlli,
            "verifica_secondaria": (
                rv.verifica_secondaria.model_dump(mode="json") if rv.verifica_secondaria else None
            ),
            "stato": rv.stato,
        }

    def sostituisci_righe_estratte(
        self, pagina_id: int, righe: list[RigaVerificata]
    ) -> list[dict[str, Any]]:
        """Salva le righe lette da una pagina al posto di quelle di una lettura precedente.

        Le righe già revisionate da una persona (approvate o scartate) non si toccano.
        """
        self._esegui(
            "DELETE",
            "/rest/v1/righe_estratte",
            params={"pagina_id": f"eq.{pagina_id}", "stato": "in.(da_controllare,da_rivedere)"},
        )
        if not righe:
            return []
        payload = [self.riga_verificata_a_record(pagina_id, rv) for rv in righe]
        risp = self._esegui(
            "POST",
            "/rest/v1/righe_estratte",
            json=payload,
            headers={"Prefer": "return=representation"},
        )
        return risp.json()
