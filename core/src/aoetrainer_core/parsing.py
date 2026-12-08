"""Lectura de replays con dos parsers y una representación común.

- aoe2rec (Rust, MIT): lee las versiones 62 en adelante, incluida la actual.
- mgz (Python, MIT): lee las versiones 13.34 a 66.6; se usa si aoe2rec falla.

Ambos se traducen a ParsedMatch, que es lo único que usa el análisis.
"""

from __future__ import annotations

import io
import json
import struct
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any

from . import reference


class ReplayError(Exception):
    """La replay no se pudo analizar."""


class UnsupportedReplayError(ReplayError):
    """La replay no es de Age of Empires II: Definitive Edition."""


class ReplayParseError(ReplayError):
    """Ningún parser pudo leer la replay."""


@dataclass
class ParsedPlayer:
    number: int
    name: str
    civilization: str
    color: str
    team: list[int]
    is_ai: bool | None
    profile_id: int | None
    eapm: int | None


@dataclass
class ParsedMatch:
    parser: str
    players: list[ParsedPlayer]
    perspective: int | None
    duration_s: float
    map: str
    game_type: str
    difficulty: str | None
    speed: str
    rated: bool | None
    restored: bool
    game_version: str
    save_version: float
    build_version: int | None
    played_at: str | None
    resigned: set[int] = field(default_factory=set)
    # (número de jugador, segundos, nombre de tecnología)
    research: list[tuple[int, float, str]] = field(default_factory=list)
    # (número de jugador, segundos, cantidad)
    villager_queues: list[tuple[int, float, int]] = field(default_factory=list)
    # (número de jugador, segundos, "feudal" | "castle" | "imperial")
    uptimes: list[tuple[int, float, str]] = field(default_factory=list)
    # (número de jugador, segundos, ID de tecnología): todas las investigaciones.
    research_ids: list[tuple[int, float, int]] = field(default_factory=list)
    # (número de jugador, segundos, ID de unidad, cantidad): todas las unidades encoladas.
    queues: list[tuple[int, float, int, int]] = field(default_factory=list)
    # (número de jugador, segundos, ID de edificio): edificios ordenados (no muros).
    builds: list[tuple[int, float, int]] = field(default_factory=list)
    # (número de jugador, segundos, ID de muro, casillas)
    walls: list[tuple[int, float, int, int]] = field(default_factory=list)
    # (número de jugador, segundos, "buy" | "sell", recurso 0-3, lotes de 100)
    market: list[tuple[int, float, str, int, int]] = field(default_factory=list)
    # (número de jugador, segundos) de cada comando: actividad por minuto.
    action_times: list[tuple[int, float]] = field(default_factory=list)
    undecoded_commands: int = 0


def _iso_utc(timestamp: int | float | None) -> str | None:
    if not timestamp:
        return None
    return datetime.fromtimestamp(timestamp, tz=timezone.utc).isoformat()


def _teams_from_ids(team_ids: dict[int, int]) -> dict[int, list[int]]:
    """team_id > 1 agrupa jugadores; team_id 1 (o menor) significa sin equipo."""
    groups: dict[int, list[int]] = {}
    for number, team_id in team_ids.items():
        key = team_id if team_id > 1 else 100 + number
        groups.setdefault(key, []).append(number)
    return {number: sorted(groups[key]) for key, members in groups.items() for number in members}


# --- Detección de llegada a cada edad en los avisos del juego ------------------------------

def _age_markers() -> dict[str, list[str]]:
    # Los textos de los avisos dependen del idioma de quien grabó la partida.
    # mgz mantiene la lista de idiomas; se reutiliza para no duplicarla.
    from mgz.common import chat

    return {
        "feudal": chat.FEUDAL_AGE_MARKERS,
        "castle": chat.CASTLE_AGE_MARKERS,
        "imperial": chat.IMPERIAL_AGE_MARKERS,
    }


def _age_from_system_message(payload: dict[str, Any], number: int) -> str | None:
    """Devuelve la edad si el mensaje es un aviso del sistema de avance de edad.

    En los avisos del sistema, messageAGP es exactamente "@#<jugador>" + message. En los
    mensajes que escriben los jugadores, messageAGP está vacío o incluye "Nombre: texto".
    Así un jugador no puede simular un avance de edad escribiéndolo en el chat.
    """
    message = str(payload.get("message", ""))
    if not message or payload.get("messageAGP") != f"@#{number}{message}":
        return None
    # El verbo ("advanced to", "升級至", "ulaştı"...) cambia mucho entre idiomas; el nombre
    # de la edad es más estable, y el formato de arriba ya garantiza que es un aviso.
    markers = _age_markers()
    for key in ("imperial", "castle", "feudal"):
        if any(marker in message for marker in markers[key]):
            return key
    return None


# --- Comandos que aoe2rec entrega como bytes ---------------------------------------------------
# Mismo formato que documenta mgz (mgz/fast/actions.py, versiones 71094 en adelante).

def _raw(action: dict[str, Any]) -> bytes:
    return bytes(action.get("data") or [])


def _build_id(action: dict[str, Any]) -> int | None:
    raw = _raw(action)
    if len(raw) < 16:
        return None
    _selected, _x, _y, building = struct.unpack_from("<h2xffI", raw)
    return building


def _wall(action: dict[str, Any]) -> tuple[int, int] | None:
    """(ID del muro, casillas). Un tramo recto va de (x1, y1) a (x2, y2)."""
    raw = _raw(action)
    if len(raw) < 16:
        return None
    _selected, x1, y1, x2, y2, building = struct.unpack_from("<IHHHHI", raw)
    return building, max(abs(x2 - x1), abs(y2 - y1)) + 1


def _trade(action: dict[str, Any]) -> tuple[int, int] | None:
    """(recurso, lotes de 100) de una compra o venta en el mercado."""
    raw = _raw(action)
    if len(raw) < 4:
        return None
    resource, amount = struct.unpack_from("<hh", raw)
    return (resource, amount) if 0 <= resource <= 3 and amount > 0 else None


# --- aoe2rec ---------------------------------------------------------------------------------

def _map_name(settings: dict[str, Any]) -> str:
    """Nombre del mapa: oficial según aocref o, si es personalizado, el del archivo .rms."""
    map_id = settings["resolved_map_id"]
    known = reference.dataset()["maps"].get(str(map_id))
    if known:
        return known
    for entry in settings.get("rms_strings") or []:
        parts = str(entry).split(":")
        if len(parts) > 2 and parts[2].strip():
            name = parts[2].strip()
            return name[:-4] if name.lower().endswith(".rms") else name
    return reference.map_name(map_id)


def parse_with_aoe2rec(data: bytes) -> ParsedMatch:
    from aoe2rec_py import parse_rec

    rec = parse_rec(data)
    header = rec["chapters"][0]["zheader"]
    settings = header["game_settings"]
    replay = header["replay"]
    start_ms = replay.get("world_time") or 0

    raw_players = {p["player_number"]: p for p in settings["players"]}
    teams = _teams_from_ids({n: p["resolved_team_id"] for n, p in raw_players.items()})

    match = ParsedMatch(
        parser="aoe2rec",
        players=[],
        perspective=replay.get("rec_player") if replay.get("rec_player") in raw_players else None,
        duration_s=0.0,
        map=_map_name(settings),
        game_type=reference.game_type_name(settings["game_type"]),
        difficulty=str(settings["difficulty"]) if settings.get("difficulty") is not None else None,
        speed=reference.speed_name(float(settings["speed"])),
        rated=bool(settings.get("ranked")),
        restored=start_ms > 0,
        game_version=str(header.get("game", "")),
        save_version=float(f"{header['version_major']}.{header['version_minor']}"),
        build_version=header.get("build"),
        played_at=_iso_utc(settings.get("timestamp")),
    )

    elapsed_ms = start_ms
    actions_by_player: dict[int, int] = {n: 0 for n in raw_players}
    for chapter in rec["chapters"]:
        for operation in chapter["operations"]:
            if "Sync" in operation:
                elapsed_ms += operation["Sync"]["time_increment"]
            elif "Chat" in operation:
                try:
                    payload = json.loads(operation["Chat"]["text"])
                except (ValueError, TypeError):
                    continue
                number = payload.get("player")
                if number not in raw_players:
                    continue
                age = _age_from_system_message(payload, number)
                if age:
                    match.uptimes.append((number, elapsed_ms / 1000, age))
            elif "Action" in operation:
                seconds = operation["Action"].get("world_time", elapsed_ms) / 1000
                for kind, action in operation["Action"]["action_data"].items():
                    number = action.get("player_id")
                    if number not in raw_players:
                        continue
                    actions_by_player[number] += 1
                    match.action_times.append((number, seconds))
                    if kind == "Resign":
                        match.resigned.add(number)
                    elif kind == "Research":
                        tech = action.get("technology_type", -1)
                        name = reference.technology_name(tech)
                        if name:
                            match.research.append((number, seconds, name))
                            match.research_ids.append((number, seconds, int(tech)))
                    elif kind in ("DeQueue", "Queue"):
                        unit = action.get("unit_id")
                        amount = int(action.get("amount") or 1)
                        if isinstance(unit, int) and unit >= 0:
                            match.queues.append((number, seconds, unit, amount))
                        if unit in reference.VILLAGER_UNIT_IDS:
                            match.villager_queues.append((number, seconds, amount))
                    elif kind == "Build":
                        building = _build_id(action)
                        if building is not None:
                            match.builds.append((number, seconds, building))
                    elif kind == "Wall":
                        wall = _wall(action)
                        if wall:
                            match.walls.append((number, seconds, *wall))
                    elif kind in ("Buy", "Sell"):
                        trade = _trade(action)
                        if trade:
                            match.market.append((number, seconds, kind.lower(), *trade))

    match.duration_s = round(elapsed_ms / 1000, 3)
    minutes = (elapsed_ms - start_ms) / 60000
    for number, raw in sorted(raw_players.items()):
        human = raw.get("player_type") == 2
        match.players.append(
            ParsedPlayer(
                number=number,
                name=raw.get("name") or raw.get("ai_name") or f"Jugador {number}",
                civilization=reference.civilization_name(raw["civ_id"]),
                color=reference.color_name(raw["color_id"]),
                team=teams[number],
                is_ai=not human,
                profile_id=raw.get("profile_id") if human else None,
                eapm=int(round(actions_by_player[number] / minutes)) if minutes > 0 else None,
            )
        )
    return match


# --- mgz -------------------------------------------------------------------------------------

def parse_with_mgz(data: bytes) -> ParsedMatch:
    from mgz.fast import Action, Age
    from mgz.model import parse_match
    from mgz.util import Version

    parsed = parse_match(io.BytesIO(data))
    if parsed.version is not Version.DE:
        raise UnsupportedReplayError("La replay no es de Age of Empires II: Definitive Edition.")

    offset = parsed.restored_at.total_seconds() if parsed.restored_at else 0.0
    numbers = {p.number for p in parsed.players}
    age_keys = {Age.FEUDAL_AGE: "feudal", Age.CASTLE_AGE: "castle", Age.IMPERIAL_AGE: "imperial"}

    match = ParsedMatch(
        parser="mgz",
        players=[
            ParsedPlayer(
                number=p.number,
                name=p.name,
                civilization=p.civilization,
                color=p.color,
                team=sorted(q.number for q in (p.team or [p])),
                is_ai=None,
                profile_id=p.profile_id,
                eapm=p.eapm,
            )
            for p in sorted(parsed.players, key=lambda p: p.number)
        ],
        perspective=parsed.file.perspective.number if parsed.file.perspective else None,
        duration_s=round(parsed.duration.total_seconds(), 3),
        map=parsed.map.name,
        game_type=parsed.type,
        difficulty=parsed.difficulty,
        speed=parsed.speed,
        rated=parsed.rated,
        restored=bool(parsed.restored),
        game_version=parsed.game_version,
        save_version=float(parsed.save_version),
        build_version=parsed.build_version,
        played_at=parsed.timestamp.astimezone(timezone.utc).isoformat() if parsed.timestamp else None,
        undecoded_commands=sum(1 for a in parsed.actions if a.type is Action.ERROR),
    )

    for action in parsed.actions:
        if action.type is Action.RESIGN and action.player is not None:
            match.resigned.add(action.player.number)
    for item in parsed.inputs:
        if item.player is None or item.player.number not in numbers:
            continue
        number = item.player.number
        seconds = round(item.timestamp.total_seconds() + offset, 3)
        payload = item.payload or {}
        match.action_times.append((number, seconds))
        if item.type == "Research" and item.param:
            match.research.append((number, seconds, item.param))
            if isinstance(payload.get("technology_id"), int):
                match.research_ids.append((number, seconds, payload["technology_id"]))
        elif item.type == "Queue":
            amount = int(payload.get("amount") or 1)
            unit = payload.get("unit_id")
            if not isinstance(unit, int):
                unit = reference.object_id(item.param)
            if isinstance(unit, int):
                match.queues.append((number, seconds, unit, amount))
            if item.param == "Villager":
                match.villager_queues.append((number, seconds, amount))
        elif item.type == "Build":
            building = payload.get("building_id")
            if not isinstance(building, int):
                building = reference.object_id(item.param)
            if isinstance(building, int):
                match.builds.append((number, seconds, building))
        elif item.type in ("Buy", "Sell") and isinstance(payload.get("resource_id"), int):
            amount = int(payload.get("amount") or 0)
            # Las versiones viejas anotan recursos (100, 500); las nuevas, lotes de 100.
            lots = amount // 100 if amount >= 100 else amount
            if 0 <= payload["resource_id"] <= 3 and lots > 0:
                match.market.append((number, seconds, item.type.lower(), payload["resource_id"], lots))
        # Los muros de estas versiones no traen el largo de forma confiable: no se cuentan.
    for uptime in parsed.uptimes:
        if uptime.player is not None and uptime.age in age_keys:
            match.uptimes.append((uptime.player.number, round(uptime.timestamp.total_seconds(), 3), age_keys[uptime.age]))
    return match


def parse_replay(data: bytes) -> ParsedMatch:
    """Intenta con aoe2rec y, si falla, con mgz."""
    if not data:
        raise ReplayParseError("El archivo está vacío.")
    errors = []
    try:
        return parse_with_aoe2rec(data)
    except BaseException as exc:  # aoe2rec señala errores con PanicException (BaseException)
        if isinstance(exc, (KeyboardInterrupt, SystemExit)):
            raise
        errors.append(f"aoe2rec: {str(exc).splitlines()[0] if str(exc) else type(exc).__name__}")
    try:
        return parse_with_mgz(data)
    except UnsupportedReplayError:
        raise
    except Exception as exc:
        errors.append(f"mgz: {str(exc).splitlines()[0] if str(exc) else type(exc).__name__}")
    raise ReplayParseError(
        "El archivo no es una replay válida de Age of Empires II: DE o está dañado. "
        f"Detalle técnico: {'; '.join(errors)}"
    )
