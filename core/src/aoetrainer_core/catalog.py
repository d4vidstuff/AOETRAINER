"""Nombres en español y tipo de unidad de todo el árbol del juego, por ID.

data/catalog.json lo genera app/scripts/generate_game_data.py (desde aoe2techtree); no se edita a
mano. Lo usa el análisis de replays para escribir las observaciones con los nombres del juego.
"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

CATEGORY_LABELS = {
    "infantry": "infantería",
    "archer": "arquería",
    "cavalry": "caballería",
    "siege": "asedio",
    "monk": "monjes",
    "ship": "barcos",
    "other": "otras",
}


@lru_cache(maxsize=1)
def _catalog() -> dict[str, Any]:
    path = Path(__file__).resolve().parent / "data" / "catalog.json"
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"units": {}, "buildings": {}, "techs": {}}


def unit_name(unit_id: int) -> str:
    entry = _catalog()["units"].get(str(unit_id))
    return entry["name"] if entry else f"Unidad {unit_id}"


def unit_category(unit_id: int) -> str:
    """eco, infantry, archer, cavalry, siege, monk, ship u other."""
    if unit_id == 293:  # Aldeana: mismo que el aldeano.
        return "eco"
    entry = _catalog()["units"].get(str(unit_id))
    return entry["cat"] if entry else "other"


def building_name(building_id: int) -> str:
    return _catalog()["buildings"].get(str(building_id)) or f"Edificio {building_id}"


def tech_name(tech_id: int) -> str:
    return _catalog()["techs"].get(str(tech_id)) or f"Tecnología {tech_id}"


@lru_cache(maxsize=None)
def canonical_building(building_id: int) -> int:
    """Las variantes de un edificio (por ejemplo, la puerta según su orientación) tienen otro ID
    en la replay: se pasan al del catálogo buscando el mismo nombre en los datos del juego."""
    buildings = _catalog()["buildings"]
    if str(building_id) in buildings:
        return building_id
    from . import reference

    objects = reference.dataset()["objects"]
    name = objects.get(str(building_id))
    if not name:
        return building_id
    for key, other in objects.items():
        if other == name and key in buildings:
            return int(key)
    return building_id
