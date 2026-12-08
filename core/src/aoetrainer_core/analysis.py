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
from collections import Counter
from dataclasses import dataclass
from typing import Any

from . import catalog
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

SCHEMA_VERSION = 2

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


# Tiempos del juego a velocidad normal (segundos de juego).
VILLAGER_TRAIN_S = 25
LOOM_S = 25
LOOM_ID = 22
FEUDAL_ID = 101

TOWN_CENTERS = {109, 621}
HOUSE = 70
FARM = 50
PALISADE = 72
STONE_WALLS = {117, 155}
GATES = {487, 792}
RESOURCES = ("food", "wood", "stone", "gold")
RESOURCE_LABELS = {"food": "comida", "wood": "madera", "stone": "piedra", "gold": "oro"}
MILITARY = ("infantry", "archer", "cavalry", "siege", "monk", "ship", "other")

# Mejoras que tienen todas las civilizaciones (para no señalar una que la civ no tiene).
FLETCHING = 199
PADDED_ARCHER = 211
FORGING = 67
SCALE_MAIL = 74
SCALE_BARDING = 81
WHEELBARROW = 213
DOUBLE_BIT_AXE = 202
HORSE_COLLAR = 14

AGE_ORDER = ("dark", "feudal", "castle", "imperial")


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


def _per_minute(times: list[float], duration_s: float) -> list[int]:
    """Cantidad de eventos en cada minuto (no acumulada)."""
    minutes = max(1, math.ceil(duration_s / 60))
    series = [0] * minutes
    for seconds in times:
        series[min(minutes - 1, max(0, int(seconds // 60)))] += 1
    return series


def _age_at(seconds: float, reached: dict[str, float]) -> str:
    age = "dark"
    for key in AGE_KEYS:
        if key in reached and seconds >= reached[key]:
            age = key
    return age


def tc_idle_seconds(work: list[tuple[float, float]], until: float) -> float:
    """Tiempo sin producir del centro urbano hasta `until` (normalmente el clic a Feudal).

    `work` son (momento en que se encola, segundos de trabajo): aldeanos y Telar. Es un mínimo:
    la replay no dice si faltaron recursos o casas, ni si se canceló algo.
    """
    busy_until = 0.0
    idle = 0.0
    for start, seconds in sorted(work):
        if start >= until:
            break
        if start > busy_until:
            idle += start - busy_until
            busy_until = start
        busy_until += seconds
    if until > busy_until:
        idle += until - busy_until
    return round(idle, 1)


def _details(
    match: ParsedMatch,
    number: int,
    reached: dict[str, float],
    research: list[tuple[float, int]],
    queues: list[tuple[float, int, int]],
    builds: list[tuple[float, int]],
    actions: list[float],
    commands_complete: bool,
) -> dict[str, Any]:
    """Producción, edificios, tecnologías, mercado y actividad de un jugador."""
    # Ejército: todo lo encolado que no es economía (aldeanos, barcos pesqueros, comercio).
    produced: dict[int, dict[str, Any]] = {}
    by_age: dict[str, Counter[str]] = {age: Counter() for age in AGE_ORDER}
    military_times: list[tuple[float, int]] = []
    for seconds, unit, amount in queues:
        category = catalog.unit_category(unit)
        if category == "eco":
            continue
        entry = produced.setdefault(unit, {"unit_id": unit, "category": category, "count": 0, "first_s": round(seconds, 3)})
        entry["count"] += amount
        by_age[_age_at(seconds, reached)][category] += amount
        military_times.append((seconds, amount))
    eco_units: Counter[int] = Counter()
    for seconds, unit, amount in queues:
        if catalog.unit_category(unit) == "eco" and unit not in (83, 293):
            eco_units[unit] += amount

    # Edificios (sin muros), con cuántos y el primero.
    buildings: dict[int, dict[str, Any]] = {}
    for seconds, raw_building in builds:
        building = 109 if raw_building in TOWN_CENTERS else catalog.canonical_building(raw_building)
        entry = buildings.setdefault(building, {"building_id": building, "count": 0, "first_s": round(seconds, 3)})
        entry["count"] += 1

    walls = {"palisade_tiles": 0, "stone_tiles": 0, "gates": 0, "first_s": None}
    for wall_number, seconds, building, tiles in match.walls:
        if wall_number != number:
            continue
        if building == PALISADE:
            walls["palisade_tiles"] += tiles
        elif building in STONE_WALLS:
            walls["stone_tiles"] += tiles
        else:
            continue
        if walls["first_s"] is None:
            walls["first_s"] = round(seconds, 3)
    walls["gates"] = sum(entry["count"] for b, entry in buildings.items() if b in GATES)

    market = {"sold": {r: 0 for r in RESOURCES}, "bought": {r: 0 for r in RESOURCES}}
    for trade_number, _seconds, kind, resource, lots in match.market:
        if trade_number == number:
            market["sold" if kind == "sell" else "bought"][RESOURCES[resource]] += lots * 100

    # Centro urbano sin producir antes del clic a Feudal (aldeanos y Telar).
    feudal_click = next((s for s, tech in research if tech == FEUDAL_ID), None)
    tc_idle = None
    villagers_ideal = None
    if commands_complete and feudal_click is not None and not match.restored:
        work = [(s, VILLAGER_TRAIN_S * amount) for s, unit, amount in queues if unit in (83, 293)]
        loom = next((s for s, tech in research if tech == LOOM_ID), None)
        if loom is not None and loom < feudal_click:
            work.append((loom, LOOM_S))
        tc_idle = tc_idle_seconds(work, feudal_click)
        busy = feudal_click - (LOOM_S if loom is not None and loom < feudal_click else 0)
        villagers_ideal = max(0, int(busy // VILLAGER_TRAIN_S))

    military_series = _cumulative_by_minute([_Event(s, a) for s, a in military_times], match.duration_s)
    return {
        "production": sorted(produced.values(), key=lambda e: (-e["count"], e["first_s"])) if commands_complete else None,
        "military_by_age": {age: dict(by_age[age]) for age in AGE_ORDER} if commands_complete else None,
        "military_by_minute": military_series if commands_complete else None,
        "first_military_s": round(min(s for s, _ in military_times), 3) if commands_complete and military_times else None,
        "other_units": [{"unit_id": unit, "count": count} for unit, count in eco_units.most_common()] if commands_complete else None,
        "buildings": sorted(buildings.values(), key=lambda e: e["first_s"]),
        "town_centers_built": [round(s, 3) for s, b in builds if b in TOWN_CENTERS],
        "walls": walls,
        "market": market,
        "research": [{"tech_id": tech, "time_s": round(s, 3)} for s, tech in research],
        "actions_by_minute": _per_minute(actions, match.duration_s),
        "tc_idle_before_feudal_s": tc_idle,
        "villagers_ideal_before_feudal_click": villagers_ideal,
    }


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

    research_ids: dict[int, list[tuple[float, int]]] = {n: [] for n in numbers}
    for number, seconds, tech in sorted(match.research_ids, key=lambda r: r[1]):
        if number in numbers:
            research_ids[number].append((seconds, tech))
    queues: dict[int, list[tuple[float, int, int]]] = {n: [] for n in numbers}
    for number, seconds, unit, amount in sorted(match.queues, key=lambda q: q[1]):
        if number in numbers:
            queues[number].append((seconds, unit, amount))
    builds: dict[int, list[tuple[float, int]]] = {n: [] for n in numbers}
    for number, seconds, building in sorted(match.builds, key=lambda b: b[1]):
        if number in numbers:
            builds[number].append((seconds, building))
    actions: dict[int, list[float]] = {n: [] for n in numbers}
    for number, seconds in match.action_times:
        if number in numbers:
            actions[number].append(seconds)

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
                **_details(match, number, reached[number], research_ids[number], queues[number], builds[number], actions[number], commands_complete),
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


def _top_categories(counts: dict[str, int], limit: int = 2) -> str:
    """"sobre todo caballería (18) y monjes (2)"."""
    ordered = sorted(((c, n) for c, n in counts.items() if n > 0), key=lambda x: -x[1])[:limit]
    parts = [f"{catalog.CATEGORY_LABELS.get(c, c)} ({n})" for c, n in ordered]
    return " y ".join(parts)


def _total(counts: dict[str, int] | None) -> int:
    return sum(counts.values()) if counts else 0


def _category_total(player: dict[str, Any], category: str) -> int:
    return sum(e["count"] for e in player.get("production") or [] if e["category"] == category)


def _researched(player: dict[str, Any], tech: int, before: float | None = None) -> bool:
    return any(r["tech_id"] == tech and (before is None or r["time_s"] <= before) for r in player.get("research") or [])


def _join(items: list[str]) -> str:
    return items[0] if len(items) == 1 else ", ".join(items[:-1]) + " y " + items[-1]


def build_insights(report: dict[str, Any]) -> list[dict[str, Any]]:
    """Observaciones factuales para el jugador que grabó la partida (o para todos).

    Solo describe lo que pasó en la replay y lo compara con el rival; no usa objetivos inventados.
    """
    players = report["players"]
    commands_complete = report["data_quality"]["commands_complete"]
    targets = [p for p in players if p["is_perspective"]] or players
    insights: list[dict[str, Any]] = []

    for player in targets:
        number = player["number"]
        opponents = [p for p in players if p["number"] not in player["team"]]
        rival = opponents[0] if len(opponents) == 1 else None

        def add(kind: str, text: str) -> None:
            insights.append({"player_number": number, "kind": kind, "text": text})

        # --- Edades ---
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

        # --- Aldeanos y centro urbano en Alta Edad Media ---
        before = player["villagers_queued_before_feudal_click"]
        click = player["ages"]["feudal"]["clicked_s"]
        ideal = player.get("villagers_ideal_before_feudal_click")
        if before is not None and click is not None:
            text = f"Encolaste {before} aldeanos antes del clic a Feudal ({format_clock(click)})"
            if ideal is not None and before < ideal:
                text += f"; con el centro urbano sin parar desde el minuto 0 salían {ideal}"
            add("villagers", text + ".")
        idle = player.get("tc_idle_before_feudal_s")
        if idle is not None and click is not None:
            if idle >= 20:
                lost = round(idle / VILLAGER_TRAIN_S)
                extra = f" (unos {lost} aldeanos menos)" if lost >= 1 else ""
                add(
                    "tc",
                    f"Tu centro urbano estuvo al menos {format_clock(idle)} sin producir antes del clic a Feudal{extra}. "
                    "Encolá de a 1 o 2 aldeanos y mirá el centro urbano cada vez que mandás aldeanos a trabajar.",
                )
            else:
                add("tc", "Produjiste aldeanos casi sin parar hasta el clic a Feudal (menos de 20 s sin producir).")

        if commands_complete and not any(t["name"] == "Loom" for t in player["eco_techs"]):
            add("eco", "No investigaste Loom (Telar) en toda la partida.")

        # --- Ejército ---
        if commands_complete and player.get("production") is not None:
            production = player["production"]
            first = player.get("first_military_s")
            if first is not None:
                first_unit = min(production, key=lambda e: e["first_s"])
                text = f"Tu primera unidad militar fue {catalog.unit_name(first_unit['unit_id'])} a las {format_clock(first)}"
                if rival and rival.get("first_military_s") is not None:
                    rival_first = min(rival["production"], key=lambda e: e["first_s"])
                    text += (
                        f"; la de {rival['name']}, {catalog.unit_name(rival_first['unit_id'])} a las "
                        f"{format_clock(rival['first_military_s'])}"
                    )
                add("military", text + ".")
            elif rival and rival.get("first_military_s") is not None:
                add("military", f"No hiciste unidades militares; {rival['name']} empezó a las {format_clock(rival['first_military_s'])}.")

            by_age = player.get("military_by_age") or {}
            for age, label in (("feudal", "En Feudal"), ("castle", "En Castillos"), ("imperial", "En Imperial")):
                mine_count = _total(by_age.get(age))
                theirs = _total((rival.get("military_by_age") or {}).get(age)) if rival else 0
                if mine_count == 0 and theirs == 0:
                    continue
                text = f"{label} encolaste {mine_count} unidades militares"
                if mine_count:
                    text += f", sobre todo {_top_categories(by_age[age])}"
                if rival:
                    text += f"; {rival['name']}, {theirs}"
                    if theirs:
                        text += f" (sobre todo {_top_categories(rival['military_by_age'][age])})"
                add("military", text + ".")

            # Mejoras de herrería para lo que más hiciste.
            reached_castle = player["ages"]["castle"]["reached_s"]
            archers = _category_total(player, "archer")
            melee = _category_total(player, "infantry") + _category_total(player, "cavalry")
            if archers >= 10 and not _researched(player, FLETCHING):
                add("upgrade", f"Encolaste {archers} unidades de arquería y nunca investigaste Emplumado de flechas (+1 ataque y alcance).")
            if archers >= 10 and not _researched(player, PADDED_ARCHER):
                add("upgrade", f"Con {archers} unidades de arquería, no investigaste Armadura acolchada para arqueros.")
            if melee >= 10 and not _researched(player, FORGING):
                add("upgrade", f"Encolaste {melee} unidades de infantería y caballería y nunca investigaste Forja (+1 ataque).")
            if _category_total(player, "cavalry") >= 10 and not _researched(player, SCALE_BARDING):
                add("upgrade", "Hiciste bastante caballería sin investigar Barda de escamas (armadura de caballería).")
            if _category_total(player, "infantry") >= 10 and not _researched(player, SCALE_MAIL):
                add("upgrade", "Hiciste bastante infantería sin investigar Cota de escamas (armadura de infantería).")

            # Economía al llegar a Castillos.
            if reached_castle is not None:
                missing = [
                    catalog.tech_name(tech)
                    for tech in (DOUBLE_BIT_AXE, WHEELBARROW)
                    if not _researched(player, tech, reached_castle)
                ]
                farms = next((b["count"] for b in player.get("buildings") or [] if b["building_id"] == FARM), 0)
                if farms >= 6 and not _researched(player, HORSE_COLLAR, reached_castle):
                    missing.append(catalog.tech_name(HORSE_COLLAR))
                if missing:
                    add("upgrade", f"Llegaste a Castillos sin {_join(missing)}.")

        # --- Expansión, muros y mercado (solo si se leyeron todos los comandos) ---
        if not commands_complete:
            continue
        town_centers = player.get("town_centers_built") or []
        if town_centers:
            text = f"Construiste {len(town_centers)} {'centro urbano' if len(town_centers) == 1 else 'centros urbanos'} más (el primero a las {format_clock(town_centers[0])})"
            if rival is not None:
                theirs = rival.get("town_centers_built") or []
                text += f"; {rival['name']}, {len(theirs)}"
            add("build", text + ".")
        elif player["ages"]["castle"]["reached_s"] is not None and rival and rival.get("town_centers_built"):
            add("build", f"No construiste centros urbanos extra; {rival['name']} hizo {len(rival['town_centers_built'])}.")

        walls = player.get("walls") or {}
        if walls.get("palisade_tiles") or walls.get("stone_tiles"):
            parts = []
            if walls.get("palisade_tiles"):
                tiles = walls["palisade_tiles"]
                parts.append(f"{tiles} {'casilla' if tiles == 1 else 'casillas'} de empalizada")
            if walls.get("stone_tiles"):
                tiles = walls["stone_tiles"]
                parts.append(f"{tiles} {'casilla' if tiles == 1 else 'casillas'} de muro de piedra")
            add("build", f"Amurallaste {_join(parts)} (desde las {format_clock(walls['first_s'])}).")

        market = player.get("market") or {}
        sold = {r: n for r, n in (market.get("sold") or {}).items() if n}
        bought = {r: n for r, n in (market.get("bought") or {}).items() if n}
        if sold or bought:
            parts = []
            if sold:
                parts.append("vendiste " + _join([f"{n} de {RESOURCE_LABELS[r]}" for r, n in sold.items()]))
            if bought:
                parts.append("compraste " + _join([f"{n} de {RESOURCE_LABELS[r]}" for r, n in bought.items()]))
            add("market", "En el mercado " + " y ".join(parts) + ". Cada compra y venta sube o baja el precio: conviene más mover aldeanos.")

    return insights
