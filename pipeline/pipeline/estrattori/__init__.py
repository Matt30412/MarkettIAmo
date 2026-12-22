"""Registro degli estrattori multi-provider per i volantini."""

from __future__ import annotations

from typing import Any

from .base import (
    PROMPT_SISTEMA_VOLANTINO,
    ErroreEstrattore,
    EstrattorePagina,
    parsa_righe_json,
)
from .mineru import (
    EstrattoreMinerU,
    estrai_righe_da_markdown,
    estrai_testo_da_mineru_json,
)
from .openai_compat import PRESET_PROVIDER, EstrattoreOpenAICompat

REGISTRO_ESTRATTORI: dict[str, type[Any]] = {
    **{nome: EstrattoreOpenAICompat for nome in PRESET_PROVIDER},
    "mineru": EstrattoreMinerU,
}


def crea_estrattore(provider: str, **kwargs: Any) -> EstrattorePagina:
    """Factory per creare un estrattore a partire dal nome del provider."""
    if provider not in REGISTRO_ESTRATTORI:
        disponibili = ", ".join(sorted(REGISTRO_ESTRATTORI))
        raise ValueError(f"Provider estrattore sconosciuto '{provider}'. Disponibili: {disponibili}")
    if provider == "mineru":
        return EstrattoreMinerU(**kwargs)
    return EstrattoreOpenAICompat(provider, **kwargs)


__all__ = [
    "ErroreEstrattore",
    "EstrattoreMinerU",
    "EstrattoreOpenAICompat",
    "EstrattorePagina",
    "PRESET_PROVIDER",
    "PROMPT_SISTEMA_VOLANTINO",
    "REGISTRO_ESTRATTORI",
    "crea_estrattore",
    "estrai_righe_da_markdown",
    "estrai_testo_da_mineru_json",
    "parsa_righe_json",
]
