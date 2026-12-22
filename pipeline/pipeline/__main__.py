"""Riga di comando della pipeline.

    python -m pipeline connettori
    python -m pipeline negozi crai --lat 40.7975 --lng 14.0495 --raggio 10
    python -m pipeline scopri crai --lat 40.7975 --lng 14.0495 --raggio 10
    python -m pipeline estrai volantino.pdf --provider qwen-vl --verificatore glm-vl
    python -m pipeline tick --provider qwen-vl --verificatore glm-vl
"""

from __future__ import annotations

import argparse
import json
import logging
import os
import sys
from dataclasses import asdict
from datetime import date
from pathlib import Path
from typing import Any

import httpx

from .connettori import REGISTRO
from .estrattori import REGISTRO_ESTRATTORI, ErroreEstrattore, crea_estrattore
from .pdf_renderer import DipendenzePdfMancanti, renderizza_pdf
from .supabase_client import ErroreSupabase, SupabaseClient
from .tick import esegui_tick
from .verifica import verifica_pagina

# Errori attesi (rete, configurazione, dati): si spiegano in una riga, senza traceback.
ERRORI_ATTESI = (ErroreEstrattore, ErroreSupabase, DipendenzePdfMancanti, httpx.HTTPError, PermissionError, ValueError)


def _comando_elenco_connettori(_: argparse.Namespace) -> int:
    for catena_id in sorted(REGISTRO):
        s = REGISTRO[catena_id].scheda()
        stato = "PRONTO" if s.pronto_per_produzione else s.stato.upper().replace("_", " ")
        print(f"{catena_id:<8} {stato:<14} host: {', '.join(sorted(s.host_ammessi)) or '-'}")
        print(f"         {s.note}")
    return 0


def _comando_connettore(a: argparse.Namespace) -> int:
    cls = REGISTRO[a.catena]
    scheda = cls.scheda()
    if not scheda.pronto_per_produzione:
        print(
            f"Attenzione: il connettore {a.catena} non è pronto per la produzione "
            f"({scheda.stato}, termini d'uso letti: {scheda.termini_letti_il or 'no'}).",
            file=sys.stderr,
        )
    connettore = cls()
    try:
        negozi = connettore.negozi_vicini(a.lat, a.lng, a.raggio)
        if a.comando == "negozi":
            print(json.dumps([asdict(n) for n in negozi], ensure_ascii=False, indent=2))
        else:
            for v in connettore.scopri(negozi):
                print(v.model_dump_json())
    finally:
        connettore.close()
    return 0


def _comando_estrai(a: argparse.Namespace) -> int:
    percorso_pdf = Path(a.pdf)
    if not percorso_pdf.is_file():
        print(f"File PDF non trovato: {percorso_pdf}", file=sys.stderr)
        return 2

    pagine = renderizza_pdf(percorso_pdf.read_bytes(), dpi=a.dpi)
    if a.pagina is not None:
        pagine = [p for p in pagine if p.numero == a.pagina]
        if not pagine:
            print(f"Pagina {a.pagina} non trovata nel PDF", file=sys.stderr)
            return 2

    opzioni = {"modello": a.modello, "base_url": a.base_url}
    estrattore = crea_estrattore(a.provider, **{k: v for k, v in opzioni.items() if v})
    verificatore = None
    if a.verificatore:
        opzioni_ver = {"modello": a.modello_verificatore} if a.modello_verificatore else {}
        verificatore = crea_estrattore(a.verificatore, **opzioni_ver)

    output: list[dict[str, Any]] = []
    for pagina in pagine:
        risultato = estrattore.estrai(pagina)
        verificate = verifica_pagina(pagina, risultato, verificatore=verificatore, dal=a.dal, al=a.al)
        output.append(
            {
                "pagina": pagina.numero,
                "hash_immagine": pagina.hash_immagine,
                "provider": risultato.provider,
                "modello": risultato.modello,
                "righe": [rv.model_dump(mode="json") for rv in verificate],
            }
        )

    print(json.dumps(output, ensure_ascii=False, indent=2))
    return 0


def _comando_tick(a: argparse.Namespace) -> int:
    if not os.getenv("SUPABASE_URL") or not os.getenv("SUPABASE_SERVICE_ROLE_KEY"):
        print(
            "Variabili SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY non configurate.",
            file=sys.stderr,
        )
        return 2
    db = SupabaseClient()
    try:
        esito = esegui_tick(
            db,
            provider=a.provider,
            verificatore_provider=a.verificatore,
            limite=a.limite,
            dpi=a.dpi,
        )
    finally:
        db.close()

    print(json.dumps(esito, ensure_ascii=False, indent=2))
    return 1 if esito["errori"] else 0  # lo scheduler se ne accorge


def _intero_positivo(testo: str) -> int:
    valore = int(testo)
    if valore <= 0:
        raise argparse.ArgumentTypeError("deve essere maggiore di zero")
    return valore


COMANDI = {
    "connettori": _comando_elenco_connettori,
    "negozi": _comando_connettore,
    "scopri": _comando_connettore,
    "estrai": _comando_estrai,
    "tick": _comando_tick,
}


def _costruisci_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="pipeline")
    sub = p.add_subparsers(dest="comando", required=True)

    sub.add_parser("connettori", help="stato delle fonti ufficiali di ogni catena")

    for cmd in ("negozi", "scopri"):
        sp = sub.add_parser(cmd)
        sp.add_argument("catena", choices=sorted(REGISTRO))
        sp.add_argument("--lat", type=float, default=40.7975)  # Monte di Procida
        sp.add_argument("--lng", type=float, default=14.0495)
        sp.add_argument("--raggio", type=float, default=10)

    sp_estrai = sub.add_parser("estrai")
    sp_estrai.add_argument("pdf")
    sp_estrai.add_argument("--provider", choices=sorted(REGISTRO_ESTRATTORI), default="qwen-vl")
    sp_estrai.add_argument("--verificatore", choices=sorted(REGISTRO_ESTRATTORI), default=None)
    sp_estrai.add_argument("--modello", default=None)
    sp_estrai.add_argument("--modello-verificatore", default=None)
    sp_estrai.add_argument("--base-url", default=None)
    sp_estrai.add_argument("--dpi", type=_intero_positivo, default=200)
    sp_estrai.add_argument("--pagina", type=_intero_positivo, default=None)
    sp_estrai.add_argument("--dal", type=date.fromisoformat, default=None, help="AAAA-MM-GG")
    sp_estrai.add_argument("--al", type=date.fromisoformat, default=None, help="AAAA-MM-GG")

    sp_tick = sub.add_parser("tick")
    sp_tick.add_argument("--provider", choices=sorted(REGISTRO_ESTRATTORI), default="qwen-vl")
    sp_tick.add_argument("--verificatore", choices=sorted(REGISTRO_ESTRATTORI), default=None)
    sp_tick.add_argument("--limite", type=_intero_positivo, default=5)
    sp_tick.add_argument("--dpi", type=_intero_positivo, default=200)

    return p


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.WARNING, format="%(levelname)s %(name)s: %(message)s")
    a = _costruisci_parser().parse_args(argv)
    try:
        return COMANDI[a.comando](a)
    except ERRORI_ATTESI as exc:
        print(f"Errore: {exc or type(exc).__name__}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
