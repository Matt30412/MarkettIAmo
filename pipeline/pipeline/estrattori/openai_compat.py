"""Estrattore basato su endpoint OpenAI-compatible Vision/Chat (Qwen-VL, DeepSeek, GLM-VL, Gemini, locali)."""

from __future__ import annotations

import base64
import os
import time
from dataclasses import dataclass
from typing import Any

import httpx

from ..modelli import PaginaRenderizzata, RisultatoEstrazione
from .base import (
    PROMPT_SISTEMA_VOLANTINO,
    ErroreEstrattore,
    costruisci_prompt_pagina,
    parsa_righe_json,
)


@dataclass(frozen=True)
class PresetProvider:
    """Configurazione di default per un provider compatibile OpenAI."""

    nome: str
    base_url: str
    modello_default: str
    env_chiavi: tuple[str, ...]
    env_base_url: str | None = None
    richiede_chiave: bool = True
    supporta_vision: bool = True


PRESET_PROVIDER: dict[str, PresetProvider] = {
    "qwen-vl": PresetProvider(
        nome="qwen-vl",
        base_url="https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
        modello_default="Qwen/Qwen2.5-VL-72B-Instruct",
        env_chiavi=("DASHSCOPE_API_KEY", "SILICONFLOW_API_KEY", "OPENROUTER_API_KEY", "OPENAI_COMPAT_API_KEY"),
        env_base_url="QWEN_BASE_URL",
    ),
    "deepseek": PresetProvider(
        nome="deepseek",
        base_url="https://api.siliconflow.cn/v1",
        modello_default="deepseek-ai/DeepSeek-VL2",
        env_chiavi=("DEEPSEEK_API_KEY", "SILICONFLOW_API_KEY", "OPENAI_COMPAT_API_KEY"),
        env_base_url="DEEPSEEK_BASE_URL",
    ),
    "glm-vl": PresetProvider(
        nome="glm-vl",
        base_url="https://open.bigmodel.cn/api/paas/v4",
        modello_default="zai-org/GLM-4.5V",
        env_chiavi=("ZHIPU_API_KEY", "SILICONFLOW_API_KEY", "OPENAI_COMPAT_API_KEY"),
        env_base_url="GLM_BASE_URL",
    ),
    "gemini-flash": PresetProvider(
        nome="gemini-flash",
        base_url="https://generativelanguage.googleapis.com/v1beta/openai",
        modello_default="gemini-2.5-flash",
        env_chiavi=("GEMINI_API_KEY", "GOOGLE_API_KEY", "OPENAI_COMPAT_API_KEY"),
        env_base_url="GEMINI_BASE_URL",
    ),
    "locale": PresetProvider(
        nome="locale",
        base_url="http://localhost:8000/v1",
        modello_default="Qwen/Qwen2.5-VL-7B-Instruct",
        env_chiavi=("LOCAL_LLM_API_KEY", "OPENAI_COMPAT_API_KEY"),
        env_base_url="LOCAL_LLM_BASE_URL",
        richiede_chiave=False,
    ),
}

_MODELLI_SOLO_TESTO = frozenset({"deepseek-chat", "deepseek-reasoner"})


class EstrattoreOpenAICompat:
    """Client HTTPX per modelli Vision/Chat su API OpenAI-compatible (`/chat/completions`)."""

    def __init__(
        self,
        provider: str,
        *,
        modello: str | None = None,
        base_url: str | None = None,
        api_key: str | None = None,
        solo_testo: bool | None = None,
        timeout: float = 90.0,
        temperatura: float = 0.0,
        client: httpx.Client | None = None,
    ) -> None:
        if provider not in PRESET_PROVIDER:
            disponibili = ", ".join(sorted(PRESET_PROVIDER))
            raise ValueError(f"Provider OpenAI-compat sconosciuto '{provider}'. Disponibili: {disponibili}")

        preset = PRESET_PROVIDER[provider]
        self.provider = preset.nome
        self.modello = modello or preset.modello_default

        env_url = os.getenv(preset.env_base_url) if preset.env_base_url else None
        self.base_url = (base_url or env_url or preset.base_url).rstrip("/")

        chiave = api_key or next(filter(None, map(os.getenv, preset.env_chiavi)), None)
        if preset.richiede_chiave and not chiave and client is None:
            attese = ", ".join(preset.env_chiavi)
            raise ErroreEstrattore(
                f"API key mancante per provider '{self.provider}'. "
                f"Passa api_key=... oppure imposta una tra: {attese}"
            )
        self._api_key = chiave or "local-no-key"

        if solo_testo is not None:
            self.solo_testo = solo_testo
        else:
            self.solo_testo = (not preset.supporta_vision) or (self.modello in _MODELLI_SOLO_TESTO)

        self.temperatura = temperatura
        self._client_esterno = client is not None
        self._client = client or httpx.Client(timeout=timeout)

    def close(self) -> None:
        if not self._client_esterno:
            self._client.close()

    def _costruisci_messaggi(self, pagina: PaginaRenderizzata) -> list[dict[str, Any]]:
        prompt_utente = costruisci_prompt_pagina(pagina)
        if self.solo_testo:
            return [
                {"role": "system", "content": PROMPT_SISTEMA_VOLANTINO},
                {"role": "user", "content": prompt_utente},
            ]

        b64 = base64.b64encode(pagina.png_bytes).decode("ascii")
        return [
            {"role": "system", "content": PROMPT_SISTEMA_VOLANTINO},
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": prompt_utente},
                    {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{b64}"}},
                ],
            },
        ]

    @staticmethod
    def _estrai_testo_risposta(payload: dict[str, Any]) -> str:
        choices = payload.get("choices") if isinstance(payload, dict) else None
        if not isinstance(choices, list) or not choices:
            raise ErroreEstrattore("Risposta OpenAI-compat priva di 'choices'")
        scelta = choices[0] if isinstance(choices[0], dict) else {}
        if scelta.get("finish_reason") == "length":
            raise ErroreEstrattore("Risposta del modello troncata: mancherebbero offerte della pagina")
        content = (scelta.get("message") or {}).get("content")
        if isinstance(content, str):
            return content
        if isinstance(content, list):
            parti = [p.get("text", "") for p in content if isinstance(p, dict) and p.get("type") == "text"]
            return "\n".join(parti)
        raise ErroreEstrattore("Formato 'message.content' non riconosciuto nella risposta del modello")

    def estrai(self, pagina: PaginaRenderizzata) -> RisultatoEstrazione:
        if self.solo_testo and not pagina.testo_pdf:
            # Non è "pagina senza offerte": questo modello non può leggerla.
            raise ErroreEstrattore(
                f"Il modello solo-testo '{self.modello}' richiede testo_pdf sulla pagina {pagina.numero}"
            )

        inizio = time.monotonic()
        url = f"{self.base_url}/chat/completions"
        headers = {
            "Authorization": f"Bearer {self._api_key}",
            "Content-Type": "application/json",
        }
        body: dict[str, Any] = {
            "model": self.modello,
            "messages": self._costruisci_messaggi(pagina),
            "temperature": self.temperatura,
        }

        try:
            risp = self._client.post(url, headers=headers, json=body)
            risp.raise_for_status()
            payload = risp.json()
        except httpx.HTTPStatusError as exc:
            raise ErroreEstrattore(
                f"Errore HTTP {exc.response.status_code} da '{self.provider}' ({self.modello}): "
                f"{exc.response.text[:300]}"
            ) from exc
        except (httpx.HTTPError, ValueError) as exc:
            raise ErroreEstrattore(f"Errore chiamata '{self.provider}' ({self.modello}): {exc}") from exc

        latenza_ms = int((time.monotonic() - inizio) * 1000)
        testo_modello = self._estrai_testo_risposta(payload)
        try:
            righe, grezzi = parsa_righe_json(testo_modello)
        except ValueError as exc:
            raise ErroreEstrattore(f"Risposta di '{self.provider}' ({self.modello}) illeggibile: {exc}") from exc
        return RisultatoEstrazione(
            provider=self.provider,
            modello=self.modello,
            righe=righe,
            dati_grezzi={"raw_text": testo_modello, "parsed": grezzi},
            latenza_ms=latenza_ms,
        )
