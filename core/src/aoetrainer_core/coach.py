"""Arma el CONTEXTO de cada pregunta al coach (RAG por palabras clave, como coach_client.py).

Incluye, según la pregunta:
- secciones de la base de conocimiento (fundamentos, civilizaciones, referencias PRO);
- la comparación con los PRO de la partida sobre la que se pregunta;
- un resumen de las partidas del jugador, de las descargadas por el trainer o de los PRO.
"""

from __future__ import annotations

import re
import statistics
from dataclasses import dataclass, field
from typing import Any

from .analysis import format_clock
from .compare import compare_report
from .knowledge import Section, normalize, retrieve
from .library import SOURCE_LABELS, describe

MAX_CONTEXT = 9000
MAX_HISTORY = 6
OWN_WORDS = (
    "mi", "mis", "yo", "jugue", "partida", "partidas", "replay", "replays", "ultima", "ultimas",
    "mejorar", "mejoro", "progreso", "como vengo", "historial", "estadisticas",
)
PRO_WORDS = ("pro", "pros", "profesional", "profesionales", "top")
TRAINER_WORDS = ("descargada", "descargadas", "descargue", "busque", "buscadas", "analice")


@dataclass
class Context:
    text: str
    sources: list[str] = field(default_factory=list)


def _mentions(q: str, words: tuple[str, ...]) -> bool:
    return any(re.search(r"\b" + re.escape(w) + r"\b", q) for w in words)


def _median_clock(values: list[float | None]) -> str | None:
    vals = [v for v in values if v is not None]
    return format_clock(statistics.median(vals)) if len(vals) >= 2 else None


def own_games_block(summaries: list[dict[str, Any]], limit: int = 8) -> str | None:
    games = [s for s in summaries if s["source"] == "game"][:limit]
    if not games:
        return None
    lines = [f"TUS ÚLTIMAS PARTIDAS ({len(games)}, más reciente primero; datos de AOETRAINER):"]
    lines += [describe(s) for s in games]
    feudal = _median_clock([s["metrics"]["feudal"] for s in games])
    castle = _median_clock([s["metrics"]["castle"] for s in games])
    won = [s["won"] for s in games if s["won"] is not None]
    summary = []
    if feudal:
        summary.append(f"mediana de llegada a Feudal {feudal}")
    if castle:
        summary.append(f"a Castillos {castle}")
    if won:
        summary.append(f"ganó {sum(won)} de {len(won)}")
    if summary:
        lines.append("RESUMEN: " + ", ".join(summary) + ".")
    return "\n".join(lines)


def named_block(summaries: list[dict[str, Any]], source: str, q: str, force: bool, limit: int = 6) -> str | None:
    pool = [s for s in summaries if s["source"] == source]
    # Partidas de jugadores mencionados por nombre (por ejemplo "Hera" o "Viper").
    named = [
        s for s in pool
        if any(len(n) >= 3 and re.search(r"\b" + re.escape(n) + r"\b", q) for p in s["players"] for n in _name_parts(p["name"]))
    ]
    chosen = named or (pool if force else [])
    if not chosen:
        return None
    lines = [f"PARTIDAS {SOURCE_LABELS[source].upper()} ({min(limit, len(chosen))}):"]
    lines += [describe(s) for s in chosen[:limit]]
    return "\n".join(lines)


def _name_parts(name: str) -> list[str]:
    plain = normalize(name)
    parts = [plain] + [p for p in re.split(r"[^a-z0-9]+", plain) if p]
    return list(dict.fromkeys(parts))


def build_context(
    question: str,
    sections: list[Section],
    summaries: list[dict[str, Any]],
    report: dict[str, Any] | None = None,
    pro_rows: list[dict[str, Any]] | None = None,
) -> Context:
    q = normalize(question)
    blocks: list[str] = []
    sources: list[str] = []

    if report is not None:
        blocks.append(compare_report(report, pro_rows))
        sources.append("la partida elegida comparada con los PRO")

    if report is None and _mentions(q, OWN_WORDS):
        block = own_games_block(summaries)
        if block:
            blocks.append(block)
            sources.append("tus partidas")

    for source, words in (("pro", PRO_WORDS), ("trainer", TRAINER_WORDS)):
        block = named_block(summaries, source, q, force=_mentions(q, words))
        if block:
            blocks.append(block)
            sources.append(f"partidas {SOURCE_LABELS[source]}")

    used = sum(len(b) for b in blocks)
    knowledge = retrieve(question, sections, max_chars=max(1500, MAX_CONTEXT - used))
    for section in knowledge:
        blocks.append(section.text)
        sources.append(section.title)

    text = "\n\n".join(blocks)
    if len(text) > MAX_CONTEXT:
        text = text[:MAX_CONTEXT].rsplit("\n", 1)[0]
    return Context(text, list(dict.fromkeys(sources)))


def build_messages(history: list[dict[str, str]], context: Context) -> list[dict[str, str]]:
    """Historial reciente + la última pregunta con su CONTEXTO (como coach_client.py)."""
    msgs = [m for m in history if m.get("role") in ("user", "assistant") and m.get("content")][-MAX_HISTORY:]
    if not msgs or msgs[-1]["role"] != "user":
        raise ValueError("La última entrada tiene que ser una pregunta.")
    last = msgs[-1]
    if context.text:
        msgs[-1] = {"role": "user", "content": f"CONTEXTO:\n{context.text}\n\nPREGUNTA:\n{last['content']}"}
    return msgs
