"""Riga di comando della pipeline.

    python -m pipeline connettori
    python -m pipeline negozi crai --lat 40.7975 --lng 14.0495 --raggio 10
    python -m pipeline scopri crai --lat 40.7975 --lng 14.0495 --raggio 10
    python -m pipeline estrai volantino.pdf --provider qwen-vl --verificatore glm-vl
    python -m pipeline tick --provider qwen-vl --verificatore glm-vl
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
from datetime import date
from pathlib import Path
from collections.abc import Callable, Mapping
from typing import Any

from .connettori import REGISTRO, Connettore
from .estrattori import REGISTRO_ESTRATTORI, crea_estrattore
from .modelli import PaginaRenderizzata
from .pdf_renderer import renderizza_pdf
from .stati import Stato, avanza, dopo_errore
from .supabase_client import ErroreSupabase, SupabaseClient
from .verifica import verifica_pagina


def _parsa_data_opzionale(valore: str | None) -> date | None:
    if not valore:
        return None
    return date.fromisoformat(valore)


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
    negozi = connettore.negozi_vicini(a.lat, a.lng, a.raggio)
    if a.comando == "negozi":
        print(json.dumps([n.__dict__ for n in negozi], ensure_ascii=False, indent=2))
    else:
        for v in connettore.scopri(negozi):
            print(v.model_dump_json())
    return 0


def _comando_estrai(a: argparse.Namespace) -> int:
    percorso_pdf = Path(a.pdf)
    if not percorso_pdf.is_file():
        print(f"File PDF non trovato: {percorso_pdf}", file=sys.stderr)
        return 2

    pdf_bytes = percorso_pdf.read_bytes()
    pagine = renderizza_pdf(pdf_bytes, dpi=a.dpi)
    if a.pagina is not None:
        pagine = [p for p in pagine if p.numero == a.pagina]
        if not pagine:
            print(f"Pagina {a.pagina} non trovata nel PDF", file=sys.stderr)
            return 2

    kwargs_primario: dict[str, Any] = {}
    if a.modello:
        kwargs_primario["modello"] = a.modello
    if a.base_url:
        kwargs_primario["base_url"] = a.base_url

    estrattore = crea_estrattore(a.provider, **kwargs_primario)
    verificatore = None
    if a.verificatore:
        kwargs_ver: dict[str, Any] = {}
        if a.modello_verificatore:
            kwargs_ver["modello"] = a.modello_verificatore
        verificatore = crea_estrattore(a.verificatore, **kwargs_ver)

    dal = _parsa_data_opzionale(a.dal)
    al = _parsa_data_opzionale(a.al)

    output: list[dict[str, Any]] = []
    for pagina in pagine:
        risultato = estrattore.estrai(pagina)
        verificate = verifica_pagina(
            pagina,
            risultato,
            verificatore=verificatore,
            dal=dal,
            al=al,
        )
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


def esegui_tick(
    db: SupabaseClient,
    *,
    provider: str = "qwen-vl",
    verificatore_provider: str | None = None,
    limite: int = 5,
    dpi: int = 200,
    connettori: Mapping[str, Callable[[], Connettore]] = REGISTRO,
) -> dict[str, int]:
    """Avanza di un passo i volantini presenti su Supabase secondo `stati.py`.

    I PDF si scaricano SEMPRE tramite il connettore della catena: così valgono anche qui gli host
    ufficiali, robots.txt, le pause e il limite di dimensione.
    """
    contatori = {"scaricati": 0, "letti": 0, "controllati": 0, "errori": 0}
    istanze: dict[str, Connettore] = {}

    # 1. SCOPERTO -> SCARICATO -> PAGINE_PRONTE
    for vol in db.ottieni_volantini_per_stato(Stato.SCOPERTO, limite=limite):
        vol_id = int(vol["id"])
        tentativi = int(vol.get("tentativi") or 0)
        url_pdf = vol.get("url_pdf")
        if not url_pdf:
            nuovo_stato, nuovi_tent = dopo_errore(Stato.SCOPERTO, tentativi)
            db.aggiorna_volantino(
                vol_id,
                stato=nuovo_stato,
                tentativi=nuovi_tent,
                errore="url_pdf mancante",
            )
            contatori["errori"] += 1
            continue
        try:
            catena_id = str(vol.get("catena_id") or "")
            if catena_id not in istanze:
                if catena_id not in connettori:
                    raise LookupError(f"nessun connettore per la catena {catena_id!r}")
                istanze[catena_id] = connettori[catena_id]()
            pdf_bytes = istanze[catena_id].scarica_pdf(url_pdf)

            hash_pdf = hashlib.sha256(pdf_bytes).hexdigest()
            stato_scaricato = avanza(Stato.SCOPERTO)
            db.aggiorna_volantino(vol_id, stato=stato_scaricato, hash_pdf=hash_pdf, errore=None)

            pagine = renderizza_pdf(pdf_bytes, dpi=dpi)
            for pag in pagine:
                percorso = f"volantini/{vol_id}/pagina_{pag.numero:03d}.png"
                db.carica_immagine_pagina(percorso, pag.png_bytes)
                db.inserisci_pagina(
                    vol_id,
                    pag.numero,
                    percorso,
                    pag.hash_immagine,
                    testo_pdf=pag.testo_pdf,
                    upsert=True,
                )

            db.aggiorna_volantino(vol_id, stato=avanza(stato_scaricato))
            contatori["scaricati"] += 1
        except Exception as exc:  # noqa: BLE001
            nuovo_stato, nuovi_tent = dopo_errore(Stato.SCOPERTO, tentativi)
            db.aggiorna_volantino(vol_id, stato=nuovo_stato, tentativi=nuovi_tent, errore=str(exc)[:500])
            contatori["errori"] += 1

    # 2. PAGINE_PRONTE -> IN_LETTURA -> LETTO -> CONTROLLATO -> IN_REVISIONE
    pronti = db.ottieni_volantini_per_stato(Stato.PAGINE_PRONTE, limite=limite)
    if pronti:
        estrattore = crea_estrattore(provider)
        verificatore = crea_estrattore(verificatore_provider) if verificatore_provider else None
        for vol in pronti:
            vol_id = int(vol["id"])
            tentativi = int(vol.get("tentativi") or 0)
            dal = _parsa_data_opzionale(vol.get("valido_dal"))
            al = _parsa_data_opzionale(vol.get("valido_al"))
            try:
                stato_corr = avanza(Stato.PAGINE_PRONTE)  # IN_LETTURA
                db.aggiorna_volantino(vol_id, stato=stato_corr, errore=None)

                for pag_row in db.ottieni_pagine_volantino(vol_id):
                    if pag_row.get("stato") == "letta":
                        continue
                    pag_id = int(pag_row["id"])
                    db.aggiorna_pagina(pag_id, stato="in_lettura")
                    png_bytes = db.scarica_immagine_pagina(pag_row["percorso_immagine"])
                    pag_model = PaginaRenderizzata(
                        numero=int(pag_row["numero"]),
                        png_bytes=png_bytes,
                        hash_immagine=pag_row["hash_immagine"],
                        testo_pdf=pag_row.get("testo_pdf"),
                    )
                    ris = estrattore.estrai(pag_model)
                    verificate = verifica_pagina(
                        pag_model,
                        ris,
                        verificatore=verificatore,
                        dal=dal,
                        al=al,
                    )
                    db.inserisci_righe_estratte(pag_id, verificate)
                    db.aggiorna_pagina(pag_id, stato="letta")

                stato_letto = avanza(stato_corr)  # LETTO
                stato_ctrl = avanza(stato_letto)  # CONTROLLATO
                stato_rev = avanza(stato_ctrl)  # IN_REVISIONE
                db.aggiorna_volantino(vol_id, stato=stato_rev)
                contatori["letti"] += 1
                contatori["controllati"] += 1
            except Exception as exc:  # noqa: BLE001
                nuovo_stato, nuovi_tent = dopo_errore(Stato.PAGINE_PRONTE, tentativi)
                db.aggiorna_volantino(
                    vol_id, stato=nuovo_stato, tentativi=nuovi_tent, errore=str(exc)[:500]
                )
                contatori["errori"] += 1

    return contatori


def _comando_tick(a: argparse.Namespace) -> int:
    if not os.getenv("SUPABASE_URL") or not os.getenv("SUPABASE_SERVICE_ROLE_KEY"):
        print(
            "Variabili SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY non configurate.",
            file=sys.stderr,
        )
        return 2
    try:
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
    except ErroreSupabase as exc:
        print(str(exc), file=sys.stderr)
        return 1

    print(json.dumps(esito, ensure_ascii=False, indent=2))
    return 0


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
    sp_estrai.add_argument("--dpi", type=int, default=200)
    sp_estrai.add_argument("--pagina", type=int, default=None)
    sp_estrai.add_argument("--dal", default=None)
    sp_estrai.add_argument("--al", default=None)

    sp_tick = sub.add_parser("tick")
    sp_tick.add_argument("--provider", choices=sorted(REGISTRO_ESTRATTORI), default="qwen-vl")
    sp_tick.add_argument("--verificatore", choices=sorted(REGISTRO_ESTRATTORI), default=None)
    sp_tick.add_argument("--limite", type=int, default=5)
    sp_tick.add_argument("--dpi", type=int, default=200)

    return p


def main(argv: list[str] | None = None) -> int:
    parser = _costruisci_parser()
    a = parser.parse_args(argv)
    if a.comando == "connettori":
        return _comando_elenco_connettori(a)
    if a.comando in ("negozi", "scopri"):
        return _comando_connettore(a)
    if a.comando == "estrai":
        return _comando_estrai(a)
    if a.comando == "tick":
        return _comando_tick(a)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
