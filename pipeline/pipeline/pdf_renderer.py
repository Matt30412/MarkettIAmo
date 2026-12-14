"""Rendering dei PDF dei volantini in immagini PNG ed estrazione testo nativo."""

from __future__ import annotations

import hashlib
import importlib
import io
from typing import Any

from .modelli import PaginaRenderizzata


class DipendenzePdfMancanti(ImportError):
    """Sollevata quando le dipendenze opzionali `[pdf]` non sono installate."""


def _importa_librerie_pdf() -> tuple[Any, Any]:
    mancanti: list[str] = []
    pypdfium2 = None
    pdfplumber = None
    try:
        pypdfium2 = importlib.import_module("pypdfium2")
    except ImportError:
        mancanti.append("pypdfium2")
    try:
        pdfplumber = importlib.import_module("pdfplumber")
    except ImportError:
        mancanti.append("pdfplumber")

    if mancanti:
        elenco = ", ".join(mancanti)
        raise DipendenzePdfMancanti(
            f"Librerie PDF opzionali mancanti ({elenco}). "
            "Installa con: pip install 'supermarkettiamo-pipeline[pdf]'"
        )
    return pypdfium2, pdfplumber


def renderizza_pdf(pdf_bytes: bytes, dpi: int = 200) -> list[PaginaRenderizzata]:
    """Renderizza ogni pagina di un PDF in PNG e ne estrae il testo nativo.

    - `png_bytes`: immagine PNG della pagina renderizzata a `dpi` (default 200).
    - `hash_immagine`: SHA-256 esadecimale dei byte PNG.
    - `testo_pdf`: testo nativo estratto via pdfplumber (`None` se pagina solo raster).
    """
    if not pdf_bytes:
        raise ValueError("pdf_bytes vuoto: impossibile renderizzare il PDF")
    if dpi <= 0:
        raise ValueError("dpi deve essere positivo")

    pdfium, pdfplumber = _importa_librerie_pdf()
    scale = dpi / 72.0
    pagine: list[PaginaRenderizzata] = []

    pdf_doc = pdfium.PdfDocument(pdf_bytes)
    try:
        with pdfplumber.open(io.BytesIO(pdf_bytes)) as plumber_doc:
            num_pagine = len(pdf_doc)
            for idx in range(num_pagine):
                page = pdf_doc[idx]
                bitmap = None
                try:
                    bitmap = page.render(scale=scale)
                    pil_image = bitmap.to_pil()
                    buf = io.BytesIO()
                    pil_image.save(buf, format="PNG")
                    png_bytes = buf.getvalue()
                    larghezza, altezza = pil_image.size
                finally:
                    if bitmap is not None and hasattr(bitmap, "close"):
                        bitmap.close()
                    if hasattr(page, "close"):
                        page.close()

                testo_pdf: str | None = None
                if idx < len(plumber_doc.pages):
                    estratto = plumber_doc.pages[idx].extract_text() or ""
                    testo_pulito = estratto.strip()
                    testo_pdf = testo_pulito if testo_pulito else None

                hash_immagine = hashlib.sha256(png_bytes).hexdigest()
                pagine.append(
                    PaginaRenderizzata(
                        numero=idx + 1,
                        png_bytes=png_bytes,
                        hash_immagine=hash_immagine,
                        testo_pdf=testo_pdf,
                        larghezza=larghezza,
                        altezza=altezza,
                    )
                )
    finally:
        if hasattr(pdf_doc, "close"):
            pdf_doc.close()

    return pagine
