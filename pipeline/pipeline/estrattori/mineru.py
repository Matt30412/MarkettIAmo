"""Adapter per opendatalab/MinerU (parsing JSON/Markdown locale o istanza HTTP MinerU)."""

from __future__ import annotations

import html
import re
import time
from typing import Any

import httpx

from ..modelli import PaginaRenderizzata, RigaLetta, RisultatoEstrazione
from .base import ErroreEstrattore, EstrattorePagina, parsa_decimale

_RE_TR = re.compile(r"<tr[^>]*>(.*?)</tr>", re.DOTALL | re.IGNORECASE)
_RE_TD = re.compile(r"<t[dh][^>]*>(.*?)</t[dh]>", re.DOTALL | re.IGNORECASE)
_RE_TAG = re.compile(r"<[^>]+>")
_RE_PREZZO = re.compile(
    r"(?:€\s*(?P<p1>\d{1,4}(?:[.,]\d{1,2})?)|(?P<p2>\d{1,4}[.,]\d{2})\s*€)",
    re.IGNORECASE,
)
_RE_FORMATO_INLINE = re.compile(
    r"\b(?:\d+\s*[x×]\s*)?\d+(?:[.,]\d+)?\s*(?:kg|gr|g|hg|lt|l|cl|ml|pz|pezzi|uova|rotoli)\b",
    re.IGNORECASE,
)
_RE_CARTA = re.compile(r"\b(?:con\s+carta|solo\s+carta|fidaty|club|socio)\b", re.IGNORECASE)
_RE_PRIMA_PREZZO = re.compile(
    r"\b(?:prima|da|anzich[eé]|listino)\s*:?\s*€?\s*(\d{1,4}[.,]\d{2})\s*€?",
    re.IGNORECASE,
)


# "€ 2,58/kg", "2,58 € al kg", "€/kg 2,58": prezzo al kg/litro, non il prezzo della confezione.
_RE_PREZZO_UNITARIO = re.compile(
    r"(?:€\s*)?(?P<u1>\d{1,4}[.,]\d{1,2})\s*€?\s*(?:/|al\s+)\s*(?:kg|l|lt|litro|pz)\b"
    r"|€\s*/\s*(?:kg|l|lt|pz)\s*(?P<u2>\d{1,4}[.,]\d{1,2})",
    re.IGNORECASE,
)


def _pulisci_html(testo: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(_RE_TAG.sub(" ", testo))).strip()


def estrai_testo_da_mineru_json(dati: dict[str, Any] | list[Any], numero_pagina: int | None = None) -> str:
    """Estrae Markdown/testo strutturato da un output JSON di MinerU (`content_list` o `middle_json`)."""
    if isinstance(dati, dict):
        for chiave in ("md_content", "markdown", "content"):
            val = dati.get(chiave)
            if isinstance(val, str) and val.strip():
                return val.strip()
        if isinstance(dati.get("results"), dict):
            parti = [estrai_testo_da_mineru_json(v, numero_pagina) for v in dati["results"].values()]
            return "\n\n".join(p for p in parti if p)
        for chiave in ("content_list", "pdf_info"):
            if isinstance(dati.get(chiave), list):
                return estrai_testo_da_mineru_json(dati[chiave], numero_pagina)
        return ""

    blocchi: list[str] = []
    for item in dati:
        if not isinstance(item, dict):
            continue
        if numero_pagina is not None and "page_idx" in item and item["page_idx"] != numero_pagina - 1:
            continue

        # Struttura `pdf_info` (pagine -> para_blocks -> lines -> spans)
        if isinstance(item.get("para_blocks"), list):
            for blocco in item["para_blocks"]:
                testo = _testo_da_blocco_mineru(blocco)
                if testo:
                    blocchi.append(testo)
            continue

        testo = _testo_da_blocco_mineru(item)
        if testo:
            blocchi.append(testo)

    return "\n".join(blocchi).strip()


def _testo_da_blocco_mineru(blocco: dict[str, Any]) -> str:
    if isinstance(blocco.get("table_body"), str):
        return blocco["table_body"].strip()
    if isinstance(blocco.get("text"), str) and blocco["text"].strip():
        return blocco["text"].strip()
    if isinstance(blocco.get("lines"), list):
        righe_span: list[str] = []
        for linea in blocco["lines"]:
            if not isinstance(linea, dict):
                continue
            spans = linea.get("spans") or []
            pezzi = [s.get("content", "") for s in spans if isinstance(s, dict) and s.get("content")]
            if pezzi:
                righe_span.append(" ".join(pezzi).strip())
        return "\n".join(righe_span).strip()
    return ""


def _riga_da_testo_breve(testo: str) -> RigaLetta | None:
    # Prima si tolgono prezzo al kg e prezzo barrato: quello che resta è il prezzo dell'offerta.
    resto = testo
    prezzo_unitario = prezzo_prima = None
    if m := _RE_PREZZO_UNITARIO.search(resto):
        prezzo_unitario = parsa_decimale(m["u1"] or m["u2"])
        resto = _RE_PREZZO_UNITARIO.sub(" ", resto)
    if m := _RE_PRIMA_PREZZO.search(resto):
        prezzo_prima = parsa_decimale(m[1])
        resto = _RE_PRIMA_PREZZO.sub(" ", resto)

    trovati = (parsa_decimale(m["p1"] or m["p2"]) for m in _RE_PREZZO.finditer(resto))
    prezzi = [p for p in trovati if p is not None]
    if not prezzi:
        return None
    prezzo = prezzi[0]
    if prezzo_prima is None and len(prezzi) >= 2 and prezzi[1] > prezzo:
        prezzo_prima = prezzi[1]

    nome = _RE_PREZZO.sub(" ", resto)
    formato_match = _RE_FORMATO_INLINE.search(nome)
    formato = formato_match.group(0).strip() if formato_match else None
    if formato:
        nome = nome.replace(formato, " ")
    nome = re.sub(r"[|•\-–\s]+", " ", nome).strip(" ,:;.()")
    if len(nome) < 2:
        return None

    return RigaLetta(
        nome=nome,
        formato=formato,
        prezzo=prezzo,
        prezzo_prima=prezzo_prima,
        prezzo_unitario=prezzo_unitario,
        solo_con_carta=bool(_RE_CARTA.search(testo)),
        confidenza=0.75,
    )


def estrai_righe_da_markdown(markdown: str) -> list[RigaLetta]:
    """Parser deterministico di fallback su Markdown/HTML prodotto da MinerU."""
    righe: list[RigaLetta] = []

    # 1. Tabelle HTML emesse da MinerU (es. table_body)
    for tr in _RE_TR.findall(markdown):
        celle = [_pulisci_html(c) for c in _RE_TD.findall(tr)]
        celle = [c for c in celle if c]
        if len(celle) >= 2:
            riga = _riga_da_testo_breve(" ".join(celle))
            if riga is not None:
                righe.append(riga)

    testo_senza_html = _RE_TR.sub("", markdown)
    for linea in testo_senza_html.splitlines():
        linea = linea.strip()
        if not linea or linea.startswith("#") or set(linea) <= {"|", "-", ":", " "}:
            continue
        # 2. Righe di tabelle Markdown `| Prodotto | 500 g | € 1,29 |`
        if "|" in linea:
            linea = " ".join(c.strip() for c in linea.strip("|").split("|") if c.strip())
        # 3. Righe elenco/testo con prezzo esplicito
        riga = _riga_da_testo_breve(linea)
        if riga is not None:
            righe.append(riga)

    return righe


class EstrattoreMinerU:
    """Adapter per opendatalab/MinerU.

    Può lavorare in due modalità:
    1. Consuma direttamente output JSON/Markdown prodotto offline da MinerU (`da_output`).
    2. Chiama un'istanza HTTP MinerU (`base_url`, endpoint `/file_parse`) su una `PaginaRenderizzata`.

    Se `estrattore_testuale` è fornito (es. `deepseek-chat` o `locale`), delega al modello
    economico l'estrazione JSON dal Markdown MinerU; altrimenti usa `estrai_righe_da_markdown`.
    """

    def __init__(
        self,
        *,
        base_url: str = "http://localhost:8000",
        endpoint: str = "/file_parse",
        modello: str = "mineru-pipeline",
        estrattore_testuale: EstrattorePagina | None = None,
        timeout: float = 120.0,
        client: httpx.Client | None = None,
    ) -> None:
        self.provider = "mineru"
        self.modello = modello
        self.base_url = base_url.rstrip("/")
        self.endpoint = endpoint if endpoint.startswith("/") else f"/{endpoint}"
        self.estrattore_testuale = estrattore_testuale
        self._client_esterno = client is not None
        self._client = client or httpx.Client(timeout=timeout)

    def close(self) -> None:
        if not self._client_esterno:
            self._client.close()
        if self.estrattore_testuale is not None:
            self.estrattore_testuale.close()

    def da_output(
        self,
        output_mineru: dict[str, Any] | list[Any] | str,
        pagina: PaginaRenderizzata | None = None,
    ) -> RisultatoEstrazione:
        """Converte un output JSON o Markdown già prodotto da MinerU in `RisultatoEstrazione`."""
        numero = pagina.numero if pagina is not None else 1
        if isinstance(output_mineru, str):
            markdown = output_mineru.strip()
        else:
            markdown = estrai_testo_da_mineru_json(output_mineru, numero_pagina=numero)

        if self.estrattore_testuale is not None and markdown:
            pagina_testo = PaginaRenderizzata(
                numero=numero,
                png_bytes=pagina.png_bytes if pagina is not None else b"mineru",
                hash_immagine=pagina.hash_immagine if pagina is not None else ("0" * 64),
                testo_pdf=markdown,
            )
            ris_llm = self.estrattore_testuale.estrai(pagina_testo)
            return RisultatoEstrazione(
                provider=self.provider,
                modello=f"{self.modello}+{ris_llm.modello}",
                righe=ris_llm.righe,
                dati_grezzi={"mineru_markdown": markdown, "llm": ris_llm.dati_grezzi},
                latenza_ms=ris_llm.latenza_ms,
            )

        righe = estrai_righe_da_markdown(markdown)
        return RisultatoEstrazione(
            provider=self.provider,
            modello=self.modello,
            righe=righe,
            dati_grezzi={"mineru_markdown": markdown},
        )

    def estrai(self, pagina: PaginaRenderizzata) -> RisultatoEstrazione:
        inizio = time.monotonic()
        url = f"{self.base_url}{self.endpoint}"
        files = {"files": (f"pagina_{pagina.numero}.png", pagina.png_bytes, "image/png")}
        try:
            risp = self._client.post(url, files=files)
            risp.raise_for_status()
            content_type = risp.headers.get("content-type", "")
            payload: dict[str, Any] | list[Any] | str = (
                risp.json() if "json" in content_type.lower() else risp.text
            )
        except httpx.HTTPStatusError as exc:
            raise ErroreEstrattore(
                f"Errore HTTP {exc.response.status_code} da MinerU ({url}): {exc.response.text[:300]}"
            ) from exc
        except (httpx.HTTPError, ValueError) as exc:
            raise ErroreEstrattore(f"Errore chiamata MinerU ({url}): {exc}") from exc

        risultato = self.da_output(payload, pagina=pagina)
        latenza_ms = int((time.monotonic() - inizio) * 1000)
        return risultato.model_copy(update={"latenza_ms": latenza_ms})
