"""Biblioteca de replays que puede consultar el coach.

Fuentes:
- trainer: las que descargó la app al analizar partidas de Buscar jugadores.
- game: las del juego (%USERPROFILE%\\Games\\Age of Empires 2 DE\\<id>\\savegame).
- pro: las de Actualizar referencias PRO (y las de ~/aoe2-coach/replays_pro si existen).

Cada replay se analiza una vez en segundo plano y el resultado se guarda en
%LOCALAPPDATA%\\AOETRAINER\\library (se vuelve a analizar si el archivo cambia).
"""

from __future__ import annotations

import hashlib
import json
import threading
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

from .analysis import ReplayError, analyze_file, format_clock
from .community import cache_dir as trainer_dir
from .compare import choose_player, player_metrics
from .paths import data_path

SOURCES = ("game", "trainer", "pro")
SOURCE_LABELS = {"game": "tus partidas", "trainer": "descargadas por el trainer", "pro": "de los PRO"}
MAX_PER_SOURCE = 60  # las más recientes de cada fuente


def game_dirs(home: Path | None = None) -> list[Path]:
    base = (home or Path.home()) / "Games" / "Age of Empires 2 DE"
    if not base.is_dir():
        return []
    return sorted(p / "savegame" for p in base.iterdir() if (p / "savegame").is_dir())


def pro_dirs(home: Path | None = None) -> list[Path]:
    dirs = [data_path("pros", "replays")]
    legacy = (home or Path.home()) / "aoe2-coach" / "replays_pro"
    if legacy.is_dir():
        dirs.append(legacy)
    return dirs


def default_folders() -> dict[str, list[Path]]:
    return {"game": game_dirs(), "trainer": [trainer_dir()], "pro": pro_dirs()}


def replay_id(path: Path) -> str:
    return hashlib.sha1(str(path.resolve()).lower().encode()).hexdigest()[:16]


@dataclass
class Entry:
    id: str
    source: str
    path: Path
    mtime: float
    size: int


def scan(folders: dict[str, list[Path]], per_source: int = MAX_PER_SOURCE) -> list[Entry]:
    entries: list[Entry] = []
    seen: set[str] = set()
    for source in SOURCES:
        found: list[Entry] = []
        for folder in folders.get(source, []):
            if not folder.is_dir():
                continue
            for path in folder.glob("*.aoe2record"):
                try:
                    stat = path.stat()
                except OSError:
                    continue
                rid = replay_id(path)
                if rid in seen:
                    continue
                seen.add(rid)
                found.append(Entry(rid, source, path, stat.st_mtime, stat.st_size))
        found.sort(key=lambda e: e.mtime, reverse=True)
        entries += found[:per_source]
    return entries


def summarize(report: dict[str, Any], entry: Entry) -> dict[str, Any]:
    match = report["match"]
    me = choose_player(report, None)
    metrics = player_metrics(me)
    played = match.get("played_at") or datetime.fromtimestamp(entry.mtime, timezone.utc).isoformat()
    return {
        "id": entry.id,
        "source": entry.source,
        "file": entry.path.name,
        "played_at": played,
        "map": match["map"],
        "duration_s": match["duration_s"],
        "has_ai": match.get("has_ai"),
        "difficulty": match.get("difficulty"),
        "players": [
            {
                "name": p["name"],
                "civilization": p["civilization"],
                "winner": p["winner"],
                "is_ai": p.get("is_ai"),
                "is_perspective": p.get("is_perspective"),
            }
            for p in report["players"]
        ],
        "player": me["name"],
        "metrics": {k: metrics[k] for k in ("feudal", "castle", "imperial", "vils_before_feudal", "vils_min10")},
        "eapm": me.get("eapm"),
        "won": me.get("winner"),
        "complete": report.get("data_quality", {}).get("commands_complete", True),
    }


def describe(summary: dict[str, Any]) -> str:
    """Una línea para el contexto del coach."""
    rivals = [p for p in summary["players"] if p["name"] != summary["player"]]
    me = next((p for p in summary["players"] if p["name"] == summary["player"]), None)
    vs = ", ".join(f"{p['name']} ({p['civilization']}{', IA' if p.get('is_ai') else ''})" for p in rivals)
    result = "ganó" if summary["won"] else "perdió" if summary["won"] is False else "sin resultado"
    m = summary["metrics"]
    parts = [
        f"{summary['played_at'][:10]}, {summary['map']}, {format_clock(summary['duration_s'])}",
        f"{summary['player']} ({me['civilization'] if me else '?'}) vs {vs or '?'}",
        result,
        f"Feudal {format_clock(m['feudal']) if m['feudal'] is not None else '-'}",
        f"Castillos {format_clock(m['castle']) if m['castle'] is not None else '-'}",
    ]
    if m["vils_before_feudal"] is not None:
        parts.append(f"aldeanos antes del clic a Feudal {m['vils_before_feudal']}")
    if m["vils_min10"] is not None:
        parts.append(f"aldeanos al minuto 10 {m['vils_min10']}")
    return "- " + "; ".join(parts) + "."


class Library:
    def __init__(
        self,
        folders: Callable[[], dict[str, list[Path]]] = default_folders,
        cache: Path | None = None,
        analyze: Callable[[str], dict[str, Any]] = analyze_file,
    ) -> None:
        self._folders = folders
        self._cache = cache or data_path("library")
        self._analyze = analyze
        self._lock = threading.Lock()
        self._summaries: dict[str, dict[str, Any]] = {}
        self._reports: dict[str, Path] = {}
        self._errors: dict[str, str] = {}
        self._thread: threading.Thread | None = None
        self._progress = {"done": 0, "total": 0, "running": False}
        self._last_scan = float("-inf")

    # --- análisis en segundo plano ---

    def refresh_if_stale(self, seconds: float = 60) -> None:
        """Vuelve a buscar replays nuevas si pasó un rato desde la última vez."""
        if time.monotonic() - self._last_scan >= seconds:
            self.refresh()

    def refresh(self) -> None:
        with self._lock:
            self._last_scan = time.monotonic()
            if self._thread and self._thread.is_alive():
                return
            self._thread = threading.Thread(target=self._run, name="biblioteca", daemon=True)
            self._thread.start()

    def wait(self, timeout: float | None = None) -> None:
        thread = self._thread
        if thread:
            thread.join(timeout)

    def _run(self) -> None:
        entries = scan(self._folders())
        with self._lock:
            self._progress = {"done": 0, "total": len(entries), "running": True}
            # Lo que ya no está en disco se saca.
            alive = {e.id for e in entries}
            self._summaries = {k: v for k, v in self._summaries.items() if k in alive}
        for entry in entries:
            summary = self._load_or_analyze(entry)
            with self._lock:
                if summary:
                    self._summaries[entry.id] = summary
                self._progress["done"] += 1
        with self._lock:
            self._progress["running"] = False

    def _cache_file(self, entry: Entry) -> Path:
        return self._cache / f"{entry.id}.json"

    def _load_or_analyze(self, entry: Entry) -> dict[str, Any] | None:
        cached = self._cache_file(entry)
        try:
            data = json.loads(cached.read_text(encoding="utf-8"))
            if data.get("mtime") == entry.mtime and data.get("size") == entry.size:
                self._reports[entry.id] = cached
                return summarize(data["report"], entry)
        except (OSError, ValueError, KeyError):
            pass
        try:
            report = self._analyze(str(entry.path))
        except ReplayError as exc:
            self._errors[entry.id] = str(exc)
            return None
        except Exception as exc:  # noqa: BLE001 - una replay rota no frena las demás
            self._errors[entry.id] = f"No se pudo analizar: {exc}"
            return None
        try:
            self._cache.mkdir(parents=True, exist_ok=True)
            cached.write_text(
                json.dumps({"path": str(entry.path), "mtime": entry.mtime, "size": entry.size, "report": report}),
                encoding="utf-8",
            )
            self._reports[entry.id] = cached
        except OSError:
            pass
        return summarize(report, entry)

    # --- consultas ---

    def status(self) -> dict[str, Any]:
        with self._lock:
            counts = {s: 0 for s in SOURCES}
            for summary in self._summaries.values():
                counts[summary["source"]] += 1
            return {
                **self._progress,
                "counts": counts,
                "errors": len(self._errors),
                "folders": {k: [str(p) for p in v] for k, v in self._folders().items()},
            }

    def summaries(self, source: str | None = None) -> list[dict[str, Any]]:
        with self._lock:
            items = [s for s in self._summaries.values() if source is None or s["source"] == source]
        return sorted(items, key=lambda s: s["played_at"], reverse=True)

    def report(self, rid: str) -> dict[str, Any] | None:
        path = self._reports.get(rid)
        if not path:
            return None
        try:
            return json.loads(path.read_text(encoding="utf-8"))["report"]
        except (OSError, ValueError, KeyError):
            return None
