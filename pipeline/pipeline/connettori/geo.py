"""Distanze in linea d'aria per filtrare i negozi vicini."""

from __future__ import annotations

import math

RAGGIO_TERRA_KM = 6371.0


def distanza_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Formula dell'emisenoverso (haversine), in km."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * RAGGIO_TERRA_KM * math.asin(math.sqrt(a))
