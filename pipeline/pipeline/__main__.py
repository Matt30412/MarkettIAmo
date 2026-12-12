"""Riga di comando della pipeline.

    python -m pipeline negozi crai --lat 40.7975 --lng 14.0495 --raggio 10
    python -m pipeline scopri crai --lat 40.7975 --lng 14.0495 --raggio 10

Il comando `tick` (un passo della macchina a stati per ogni volantino, ARCHITETTURA.md §5.1)
arriverà con il collegamento al database.
"""

from __future__ import annotations

import argparse
import json

from .connettori import REGISTRO


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="pipeline")
    p.add_argument("comando", choices=["negozi", "scopri"])
    p.add_argument("catena", choices=sorted(REGISTRO))
    p.add_argument("--lat", type=float, default=40.7975)  # Monte di Procida
    p.add_argument("--lng", type=float, default=14.0495)
    p.add_argument("--raggio", type=float, default=10)
    a = p.parse_args(argv)

    connettore = REGISTRO[a.catena]()
    negozi = connettore.negozi_vicini(a.lat, a.lng, a.raggio)  # type: ignore[attr-defined]
    if a.comando == "negozi":
        print(json.dumps([n.__dict__ for n in negozi], ensure_ascii=False, indent=2))
    else:
        for v in connettore.scopri(negozi):
            print(v.model_dump_json())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
