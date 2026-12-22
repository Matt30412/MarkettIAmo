"""Rendering dei PDF dei volantini in immagini PNG ed estrazione testo nativo."""

from __future__ import annotations

import hashlib
import importlib
import io
from typing import Any

from .modelli import PaginaRenderizzata

# Limiti di sicurezza: un PDF rotto o malevolo non deve esaurire la memoria.
MAX_PAGINE = 150
MAX_PIXEL_PAGINA = 60_000_000  # un A3 a 300 dpi è circa 17 milioni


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
            if num_pagine > MAX_PAGINE:
                raise ValueError(f"il PDF ha {num_pagine} pagine (massimo {MAX_PAGINE})")
            for idx in range(num_pagine):
                page = pdf_doc[idx]
                bitmap = None
                try:
                    larghezza_pt, altezza_pt = page.get_size()
                    if larghezza_pt * altezza_pt * scale**2 > MAX_PIXEL_PAGINA:
                        raise ValueError(f"pagina {idx + 1} troppo grande da renderizzare a {dpi} dpi")
                    bitmap = page.render(scale=scale)
                    pil_image = bitmap.to_pil()
                    buf = io.BytesIO()
                    pil_image.save(buf, format="PNG")
                    png_bytes = buf.getvalue()
                    larghezza, altezza = pil_image.size
                finally:
                    if bitmap is not None:
                        bitmap.close()
                    page.close()

                testo_pdf: str | None = None
                if idx < len(plumber_doc.pages):
                    estratto = plumber_doc.pages[idx].extract_text() or ""
                    testo_pdf = estratto.strip() or None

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
        pdf_doc.close()

    return pagine
