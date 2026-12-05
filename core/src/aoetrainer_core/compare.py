"""Comparación determinista de una partida contra las referencias de los PRO.

Es la lógica de comparar_replay.py del aoe2-coach, sobre un informe ya analizado. El
modelo solo recibe el resultado para explicarlo: no calcula nada.
"""

from __future__ import annotations

import json
import statistics
from pathlib import Path
from typing import Any

from .analysis import format_clock
from .paths import COACH_DATA, data_path

EXPLANATIONS = [
    "QUÉ MIDE CADA COSA (usá estas definiciones, no inventes otras):",
    "- Llegada a una edad: momento en que el jugador entra a esa edad. Clic: momento en que empieza a investigarla.",
    "- Aldeanos encolados: aldeanos mandados a producir en el Centro Urbano. Pocos = TC idle o bloqueo de población.",
    "- Telar (Loom): más vida y armadura para los aldeanos. Hacha de doble filo: los leñadores cortan madera más rápido.",
    "- Collera (Horse Collar): las granjas dan más comida antes de agotarse. Carretilla (Wheelbarrow): aldeanos más rápidos y cargan más.",
    "- Ninguna de estas tecnologías habilita unidades militares: son mejoras de economía.",
    "- Si una métrica dice '-', no hay dato: no la menciones.",
]

# clave, etiqueta, es_tiempo, menos es mejor (None: depende de la estrategia)
METRICS = [
    ("feudal", "Llegada a Feudal (edad alcanzada)", True, True),
    ("feudal_click", "Clic de investigación a Feudal", True, True),
    ("castle", "Llegada a Castillos (edad alcanzada)", True, True),
    ("imperial", "Llegada a Imperial (edad alcanzada)", True, True),
    ("vils_before_feudal", "Aldeanos encolados antes del clic a Feudal", False, None),
    ("vils_min10", "Aldeanos encolados al minuto 10", False, False),
    ("Loom", "Clic de Telar (Loom)", True, None),
    ("Double-Bit Axe", "Clic de Hacha de doble filo", True, None),
    ("Horse Collar", "Clic de Collera", True, None),
    ("Wheelbarrow", "Clic de Carretilla", True, None),
]
ECO_KEYS = ("Loom", "Double-Bit Axe", "Horse Collar", "Wheelbarrow")


def pro_rows_path() -> Path:
    """Referencias generadas en la app; si no hay, las que vienen con la app."""
    own = data_path("pros", "resumen.json")
    return own if own.is_file() else COACH_DATA / "pros_resumen.json"


def load_pro_rows(path: Path | None = None) -> list[dict[str, Any]]:
    try:
        rows = json.loads((path or pro_rows_path()).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    return rows if isinstance(rows, list) else []


def clock(seconds: float | None) -> str:
    return format_clock(seconds) if seconds is not None else "-"


def reference(values: list[float | None]) -> tuple[float, float, float, int] | None:
    vals = sorted(v for v in values if v is not None)
    if len(vals) < 3:
        return None
    q = statistics.quantiles(vals, n=4)
    return statistics.median(vals), q[0], q[2], len(vals)


def player_metrics(player: dict[str, Any]) -> dict[str, Any]:
    ages = player["ages"]
    eco = {t["name"]: t["time_s"] for t in player.get("eco_techs") or []}
    by_min = player.get("villagers_queued_by_minute")
    metrics = {
        "feudal": ages["feudal"]["reached_s"],
        "feudal_click": ages["feudal"]["clicked_s"],
        "castle": ages["castle"]["reached_s"],
        "imperial": ages["imperial"]["reached_s"],
        "vils_before_feudal": player.get("villagers_queued_before_feudal_click"),
        "vils_min10": by_min[9] if by_min and len(by_min) >= 10 else None,
    }
    for key in ECO_KEYS:
        metrics[key] = eco.get(key)
    return metrics


def pro_values(rows: list[dict[str, Any]], key: str) -> list[float | None]:
    if key == "vils_min10":
        return [r["vils_by_min"][9] for r in rows if r.get("vils_by_min") and len(r["vils_by_min"]) >= 10]
    if key in ECO_KEYS:
        return [(r.get("eco") or {}).get(key) for r in rows]
    return [r.get(key) for r in rows]


def choose_player(report: dict[str, Any], name: str | None = None) -> dict[str, Any]:
    players = report["players"]
    if name:
        found = next((p for p in players if name.lower() in p["name"].lower()), None)
        if found:
            return found
    return next((p for p in players if p.get("is_perspective")), None) or next(
        (p for p in players if not p.get("is_ai")), players[0]
    )


def compare_report(report: dict[str, Any], rows: list[dict[str, Any]] | None = None, player: str | None = None) -> str:
    rows = load_pro_rows() if rows is None else rows
    me = choose_player(report, player)
    players = report["players"]
    rivals = [p for p in players if p["number"] not in (me.get("team") or [me["number"]]) and p is not me]
    match = report["match"]
    head = (
        f"PARTIDA: {match['map']}, duración {clock(match['duration_s'])}. "
        f"Jugador analizado: {me['name']} ({me['civilization']})"
    )
    if rivals:
        head += " vs " + ", ".join(f"{r['name']} ({r['civilization']}{', IA' if r.get('is_ai') else ''})" for r in rivals)
    head += f". Resultado: {'ganó' if me['winner'] else 'perdió'}." if me.get("winner") is not None else "."
    lines = [head]
    if rows:
        lines.append(
            f"COMPARACIÓN CON PROS (mediana de {len(rows)} partidas del top mundial 1v1; ya calculada, no la recalcules):"
        )
    mine = player_metrics(me)
    complete = report.get("data_quality", {}).get("commands_complete", True)
    for key, label, is_time, less_better in METRICS:
        value = mine[key]
        ref = reference(pro_values(rows, key)) if rows else None
        fmt = clock if is_time else (lambda x: "-" if x is None else f"{x:.0f}")
        if value is None and (ref is None or not complete):
            continue  # sin dato del jugador: no se le pasa al modelo para que no lo invente
        line = f"- {label}: jugador {fmt(value)}"
        if ref:
            med, lo, hi, _ = ref
            line += f" | pros mediana {fmt(med)} (rango típico {fmt(lo)} a {fmt(hi)})"
            if value is not None:
                diff = value - med
                if is_time:
                    line += (
                        " | igual que los pros"
                        if abs(diff) < 5
                        else f" | {clock(abs(diff))} {'más tarde' if diff > 0 else 'antes'} que los pros"
                    )
                else:
                    line += f" | {abs(diff):.0f} {'menos' if diff < 0 else 'más'} que los pros"
                # Veredicto explícito: un modelo chico confunde "más" con "peor".
                tolerance = 5 if is_time else 1
                if less_better is not None and abs(diff) >= tolerance:
                    better = diff < 0 if less_better else diff > 0
                    line += " → MEJOR que los pros" if better else " → PEOR que los pros"
        elif value is None:
            line += " (no lo hizo)"
        lines.append(line)
    if len(players) != 2:
        lines.append(
            f"AVISO: esta partida tiene {len(players)} jugadores y las referencias son de 1v1: la comparación es orientativa."
        )
    if any(p.get("is_ai") for p in players):
        lines.append("AVISO: es una partida contra la IA; los tiempos de los pros son de partidas contra humanos.")
    lines += EXPLANATIONS
    own = [i["text"] for i in report.get("insights") or [] if i.get("player_number") == me["number"]]
    if own:
        lines.append("OBSERVACIONES DE AOETRAINER:")
        lines += [f"- {text}" for text in own]
    for warning in report.get("data_quality", {}).get("warnings") or []:
        lines.append(f"AVISO DE CALIDAD DE DATOS: {warning}")
    return "\n".join(lines)
