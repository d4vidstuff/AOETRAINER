"""Nombres del juego (civilizaciones, tecnologías, unidades, mapas) desde aocref."""

from __future__ import annotations

import json
import pkgutil
from functools import lru_cache
from typing import Any

# Conjunto de datos de Age of Empires II: DE en aocref.
DE_DATASET_ID = 100

VILLAGER_UNIT_IDS = frozenset({83, 293})

# IDs de tecnología de las edades.
AGE_TECH_IDS = {101: "feudal", 102: "castle", 103: "imperial"}


@lru_cache(maxsize=1)
def dataset() -> dict[str, Any]:
    raw = pkgutil.get_data("aocref", f"data/datasets/{DE_DATASET_ID}.json")
    if raw is None:
        raise RuntimeError("Faltan los datos de referencia del juego (aocref).")
    return json.loads(raw)


@lru_cache(maxsize=1)
def constants() -> dict[str, Any]:
    raw = pkgutil.get_data("aocref", "data/constants.json")
    if raw is None:
        raise RuntimeError("Faltan las constantes del juego (aocref).")
    return json.loads(raw)


def civilization_name(civ_id: int) -> str:
    civ = dataset()["civilizations"].get(str(civ_id))
    return civ["name"] if civ else f"Civilización {civ_id}"


def technology_name(tech_id: int) -> str | None:
    return dataset()["technologies"].get(str(tech_id))


def map_name(map_id: int) -> str:
    return dataset()["maps"].get(str(map_id)) or f"Mapa {map_id}"


def color_name(color_id: int) -> str:
    return constants()["player_colors"].get(str(color_id), "Gray")


def game_type_name(game_type_id: int) -> str:
    return constants()["game_types"].get(str(game_type_id), f"Tipo {game_type_id}")


def speed_name(speed: float) -> str:
    return constants()["speeds"].get(str(round(speed * 100)), "Standard")


@lru_cache(maxsize=1)
def _object_ids() -> dict[str, int]:
    """Nombre en inglés de unidad o edificio -> ID (para replays viejas que solo traen el nombre)."""
    ids: dict[str, int] = {}
    for key, name in dataset()["objects"].items():
        if name and name not in ids:
            ids[name] = int(key)
    return ids


def object_id(name: str | None) -> int | None:
    return _object_ids().get(name) if name else None
