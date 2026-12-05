"""Análisis post-partida de replays de Age of Empires II: Definitive Edition.

Una replay guarda los comandos de cada jugador, no el estado del juego. Por eso:

- Los tiempos de llegada a cada edad son exactos (el juego los anuncia en la replay).
- Los clics de investigación son el momento del comando; si después se canceló,
  la replay no lo distingue de forma fiable.
- Los aldeanos "encolados" son una cota superior de los producidos: no descuenta
  cancelaciones ni colas bloqueadas por falta de casas o recursos.
"""

from __future__ import annotations

import io
import math
from dataclasses import dataclass
from datetime import timedelta
from typing import Any, BinaryIO

from mgz.fast import Action, Age
from mgz.model import parse_match
from mgz.util import Version

SCHEMA_VERSION = 1

AGES: dict[str, tuple[str, Age]] = {
    "feudal": ("Feudal Age", Age.FEUDAL_AGE),
    "castle": ("Castle Age", Age.CASTLE_AGE),
    "imperial": ("Imperial Age", Age.IMPERIAL_AGE),
}

AGE_LABELS = {"feudal": "Feudal", "castle": "Castillos", "imperial": "Imperial"}

ECO_TECHS = (
    "Loom",
    "Double-Bit Axe",
    "Bow Saw",
    "Two-Man Saw",
    "Horse Collar",
    "Heavy Plow",
    "Crop Rotation",
    "Wheelbarrow",
    "Hand Cart",
    "Gold Mining",
    "Gold Shaft Mining",
    "Stone Mining",
    "Stone Shaft Mining",
)


class ReplayError(Exception):
    """La replay no se pudo analizar."""


class UnsupportedReplayError(ReplayError):
    """La replay no es de Age of Empires II: Definitive Edition."""


class ReplayParseError(ReplayError):
    """El parser no pudo leer la replay."""


@dataclass(frozen=True)
class _Event:
    seconds: float
    amount: int = 1


def _seconds(value: timedelta) -> float:
    return round(value.total_seconds(), 3)


def format_clock(seconds: float) -> str:
    """Formatea segundos de juego como m:ss (o h:mm:ss)."""
    total = int(seconds)
    hours, rest = divmod(total, 3600)
    minutes, secs = divmod(rest, 60)
    if hours:
        return f"{hours}:{minutes:02d}:{secs:02d}"
    return f"{minutes}:{secs:02d}"


def _parse(handle: BinaryIO):
    try:
        match = parse_match(handle)
    except Exception as exc:  # el parser lanza tipos variados según el fallo
        raise ReplayParseError(
            "El archivo no es una replay válida de Age of Empires II: DE o está dañado. "
            f"Detalle técnico: {exc}"
        ) from exc
    if match.version is not Version.DE:
        raise UnsupportedReplayError(
            "La replay no es de Age of Empires II: Definitive Edition."
        )
    return match


def analyze_bytes(data: bytes) -> dict[str, Any]:
    """Analiza una replay a partir de su contenido."""
    if not data:
        raise ReplayParseError("El archivo está vacío.")
    return _build_report(_parse(io.BytesIO(data)))


def analyze_file(path: str) -> dict[str, Any]:
    """Analiza una replay a partir de su ruta."""
    with open(path, "rb") as handle:
        return _build_report(_parse(handle))


def _cumulative_by_minute(events: list[_Event], duration_s: float) -> list[int]:
    minutes = max(1, math.ceil(duration_s / 60))
    series = []
    ordered = sorted(events, key=lambda e: e.seconds)
    index = 0
    total = 0
    for minute in range(1, minutes + 1):
        limit = minute * 60
        while index < len(ordered) and ordered[index].seconds <= limit:
            total += ordered[index].amount
            index += 1
        series.append(total)
    return series


def _build_report(match) -> dict[str, Any]:
    offset = match.restored_at or timedelta(0)
    duration_s = _seconds(match.duration)
    perspective = match.file.perspective.number if match.file.perspective else None
    undecoded = sum(1 for action in match.actions if action.type is Action.ERROR)
    commands_complete = undecoded == 0

    clicks: dict[int, dict[str, float]] = {p.number: {} for p in match.players}
    eco: dict[int, dict[str, float]] = {p.number: {} for p in match.players}
    villagers: dict[int, list[_Event]] = {p.number: [] for p in match.players}
    age_research = {name: key for key, (name, _) in AGES.items()}

    for item in match.inputs:
        if item.player is None or item.player.number not in clicks:
            continue
        number = item.player.number
        seconds = _seconds(item.timestamp + offset)
        if item.type == "Research" and item.param:
            if item.param in age_research:
                clicks[number].setdefault(age_research[item.param], seconds)
            elif item.param in ECO_TECHS:
                eco[number].setdefault(item.param, seconds)
        elif item.type == "Queue" and item.param == "Villager":
            amount = item.payload.get("amount") or 1
            villagers[number].append(_Event(seconds, int(amount)))

    reached: dict[int, dict[str, float]] = {p.number: {} for p in match.players}
    age_keys = {age: key for key, (_, age) in AGES.items()}
    for uptime in match.uptimes:
        if uptime.player is None or uptime.age not in age_keys:
            continue
        reached.setdefault(uptime.player.number, {}).setdefault(
            age_keys[uptime.age], _seconds(uptime.timestamp)
        )

    players = []
    for player in sorted(match.players, key=lambda p: p.number):
        number = player.number
        feudal_click = clicks[number].get("feudal")
        queued = villagers[number]
        players.append(
            {
                "number": number,
                "name": player.name,
                "civilization": player.civilization,
                "color": player.color,
                "team": sorted(q.number for q in (player.team or [player])),
                "winner": bool(player.winner) if match.completed else None,
                "eapm": player.eapm,
                "is_perspective": number == perspective,
                "ages": {
                    key: {
                        "clicked_s": clicks[number].get(key),
                        "reached_s": reached.get(number, {}).get(key),
                    }
                    for key in AGES
                },
                "villagers_queued_total": (
                    sum(e.amount for e in queued) if commands_complete else None
                ),
                "villagers_queued_before_feudal_click": (
                    sum(e.amount for e in queued if e.seconds <= feudal_click)
                    if commands_complete and feudal_click is not None
                    else None
                ),
                "villagers_queued_by_minute": (
                    _cumulative_by_minute(queued, duration_s) if commands_complete else None
                ),
                "eco_techs": [
                    {"name": name, "time_s": eco[number][name]}
                    for name in ECO_TECHS
                    if name in eco[number]
                ],
            }
        )

    warnings = []
    if not commands_complete:
        warnings.append(
            f"El parser no pudo decodificar {undecoded} comandos de esta versión del juego. "
            "Los tiempos de llegada a cada edad son exactos, pero las colas de aldeanos "
            "no están disponibles y los clics de investigación pueden estar incompletos."
        )

    report = {
        "schema_version": SCHEMA_VERSION,
        "match": {
            "map": match.map.name,
            "duration_s": duration_s,
            "game_type": match.type,
            "difficulty": match.difficulty,
            "speed": match.speed,
            "rated": match.rated,
            "completed": match.completed,
            "restored": match.restored,
            "game_version": match.game_version,
            "save_version": match.save_version,
            "build_version": match.build_version,
            "played_at": match.timestamp.isoformat() if match.timestamp else None,
            "perspective_number": perspective,
        },
        "players": players,
        "data_quality": {
            "commands_complete": commands_complete,
            "undecoded_commands": undecoded,
            "warnings": warnings,
        },
    }
    report["insights"] = build_insights(report)
    return report


def build_insights(report: dict[str, Any]) -> list[dict[str, Any]]:
    """Observaciones factuales para el jugador que grabó la partida.

    Solo describe lo que pasó en la replay; no usa objetivos inventados.
    """
    players = report["players"]
    commands_complete = report["data_quality"]["commands_complete"]
    targets = [p for p in players if p["is_perspective"]] or players
    insights: list[dict[str, Any]] = []

    for player in targets:
        number = player["number"]
        opponents = [p for p in players if p["number"] not in player["team"]]

        def add(kind: str, text: str) -> None:
            insights.append({"player_number": number, "kind": kind, "text": text})

        for key in AGES:
            mine = player["ages"][key]["reached_s"]
            label = AGE_LABELS[key]
            rival_times = [
                (p["ages"][key]["reached_s"], p["name"])
                for p in opponents
                if p["ages"][key]["reached_s"] is not None
            ]
            if mine is None:
                if rival_times:
                    first_time, first_name = min(rival_times)
                    add(
                        "age",
                        f"No llegaste a {label}; {first_name} llegó a las {format_clock(first_time)}.",
                    )
                continue
            if not rival_times:
                add("age", f"Llegaste a {label} a las {format_clock(mine)}.")
                continue
            first_time, first_name = min(rival_times)
            gap = mine - first_time
            if abs(gap) < 1:
                comparison = f"al mismo tiempo que {first_name}"
            elif gap > 0:
                comparison = f"{format_clock(gap)} después que {first_name}"
            else:
                comparison = f"{format_clock(-gap)} antes que {first_name}"
            add("age", f"Llegaste a {label} a las {format_clock(mine)}, {comparison}.")

        before = player["villagers_queued_before_feudal_click"]
        click = player["ages"]["feudal"]["clicked_s"]
        if before is not None and click is not None:
            add(
                "villagers",
                f"Encolaste {before} aldeanos antes del clic a Feudal ({format_clock(click)}).",
            )

        if commands_complete and not any(t["name"] == "Loom" for t in player["eco_techs"]):
            add("eco", "No investigaste Loom (Telar) en toda la partida.")

    return insights
