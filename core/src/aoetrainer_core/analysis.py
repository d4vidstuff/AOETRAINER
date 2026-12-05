"""Análisis post-partida de replays de Age of Empires II: Definitive Edition.

Una replay guarda los comandos de cada jugador, no el estado del juego. Por eso:

- Los tiempos de llegada a cada edad son exactos (el juego los anuncia en la replay).
- Los clics de investigación son el momento del comando; si después se canceló,
  la replay no lo distingue de forma fiable.
- Los aldeanos "encolados" son una cota superior de los producidos: no descuenta
  cancelaciones ni colas bloqueadas por falta de casas o recursos.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any

from .parsing import (
    ParsedMatch,
    ReplayError,
    ReplayParseError,
    UnsupportedReplayError,
    parse_replay,
)

__all__ = [
    "ReplayError",
    "ReplayParseError",
    "UnsupportedReplayError",
    "analyze_bytes",
    "analyze_file",
    "build_report",
    "build_insights",
    "format_clock",
]

SCHEMA_VERSION = 1

AGE_KEYS = ("feudal", "castle", "imperial")
AGE_RESEARCH = {"Feudal Age": "feudal", "Castle Age": "castle", "Imperial Age": "imperial"}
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


@dataclass(frozen=True)
class _Event:
    seconds: float
    amount: int = 1


def format_clock(seconds: float) -> str:
    """Formatea segundos de juego como m:ss (o h:mm:ss)."""
    total = int(seconds)
    hours, rest = divmod(total, 3600)
    minutes, secs = divmod(rest, 60)
    if hours:
        return f"{hours}:{minutes:02d}:{secs:02d}"
    return f"{minutes}:{secs:02d}"


def analyze_bytes(data: bytes) -> dict[str, Any]:
    """Analiza una replay a partir de su contenido."""
    return build_report(parse_replay(data))


def analyze_file(path: str) -> dict[str, Any]:
    """Analiza una replay a partir de su ruta."""
    with open(path, "rb") as handle:
        return analyze_bytes(handle.read())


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


def build_report(match: ParsedMatch) -> dict[str, Any]:
    numbers = {p.number for p in match.players}
    commands_complete = match.undecoded_commands == 0
    completed = bool(match.resigned)

    clicks: dict[int, dict[str, float]] = {n: {} for n in numbers}
    eco: dict[int, dict[str, float]] = {n: {} for n in numbers}
    for number, seconds, name in sorted(match.research, key=lambda r: r[1]):
        if number not in numbers:
            continue
        if name in AGE_RESEARCH:
            clicks[number].setdefault(AGE_RESEARCH[name], round(seconds, 3))
        elif name in ECO_TECHS:
            eco[number].setdefault(name, round(seconds, 3))

    villagers: dict[int, list[_Event]] = {n: [] for n in numbers}
    for number, seconds, amount in match.villager_queues:
        if number in numbers:
            villagers[number].append(_Event(seconds, amount))

    reached: dict[int, dict[str, float]] = {n: {} for n in numbers}
    for number, seconds, age in sorted(match.uptimes, key=lambda u: u[1]):
        if number in numbers:
            reached[number].setdefault(age, round(seconds, 3))

    losing_teams = {tuple(p.team) for p in match.players if p.number in match.resigned}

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
                "team": player.team,
                "winner": (tuple(player.team) not in losing_teams) if completed else None,
                "eapm": player.eapm,
                "is_ai": player.is_ai,
                "profile_id": player.profile_id,
                "is_perspective": number == match.perspective,
                "ages": {
                    key: {
                        "clicked_s": clicks[number].get(key),
                        "reached_s": reached[number].get(key),
                    }
                    for key in AGE_KEYS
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
                    _cumulative_by_minute(queued, match.duration_s) if commands_complete else None
                ),
                "eco_techs": [
                    {"name": name, "time_s": eco[number][name]}
                    for name in ECO_TECHS
                    if name in eco[number]
                ],
            }
        )

    warnings = []
    if any(clicks.values()) and not match.uptimes:
        warnings.append(
            "No se pudo leer en qué momento cada jugador llegó a cada edad: los avisos de la "
            "partida están en un idioma que la app todavía no reconoce. Los clics de "
            "investigación y las colas sí están disponibles."
        )
    if not commands_complete:
        warnings.append(
            f"El parser no pudo decodificar {match.undecoded_commands} comandos de esta versión "
            "del juego. Los tiempos de llegada a cada edad son exactos, pero las colas de aldeanos "
            "no están disponibles y los clics de investigación pueden estar incompletos."
        )

    has_ai = any(p.is_ai for p in match.players)
    report = {
        "schema_version": SCHEMA_VERSION,
        "match": {
            "map": match.map,
            "duration_s": match.duration_s,
            "game_type": match.game_type,
            # La dificultad solo tiene sentido si hay jugadores controlados por la IA.
            "difficulty": match.difficulty if has_ai else None,
            "has_ai": has_ai,
            "speed": match.speed,
            "rated": match.rated,
            "completed": completed,
            "restored": match.restored,
            "game_version": match.game_version,
            "save_version": match.save_version,
            "build_version": match.build_version,
            "played_at": match.played_at,
            "perspective_number": match.perspective,
            "parser": match.parser,
        },
        "players": players,
        "data_quality": {
            "commands_complete": commands_complete,
            "undecoded_commands": match.undecoded_commands,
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

        for key in AGE_KEYS:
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
