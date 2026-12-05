"""Actualiza las referencias PRO del coach (versión integrada de entrenar_pros.py).

Toma el top del ranking 1v1 (aoe2companion), descarga sus últimas partidas, las analiza
con el núcleo y escribe:
- %LOCALAPPDATA%\\AOETRAINER\\knowledge\\pros.md (base de conocimiento del coach)
- %LOCALAPPDATA%\\AOETRAINER\\pros\\resumen.json (para comparar partidas con los PRO)
Las replays quedan en %LOCALAPPDATA%\\AOETRAINER\\pros\\replays.
"""

from __future__ import annotations

import io
import json
import statistics
import threading
import time
import urllib.request
import zipfile
from datetime import date
from pathlib import Path
from typing import Any, Callable

from . import community, companion
from .analysis import ReplayError, analyze_bytes, format_clock
from .paths import data_path

AOE_MS = "https://aoe.ms/replay/?gameId={match}&profileId={profile}"
MAX_REPLAY = 100 * 1024 * 1024


def replays_dir() -> Path:
    return data_path("pros", "replays")


def fmt(seconds: float | None) -> str:
    return format_clock(seconds) if seconds is not None else "-"


def stat_line(values: list[float | None], label: str, clock: bool = True) -> str | None:
    vals = sorted(v for v in values if v is not None)
    if len(vals) < 3:
        return None
    q = statistics.quantiles(vals, n=4)
    show = fmt if clock else (lambda x: f"{x:.0f}")
    return f"- {label}: mediana {show(statistics.median(vals))} (rango típico {show(q[0])} a {show(q[2])}; {len(vals)} partidas)."


def pick_player(report: dict[str, Any], names: set[str]) -> dict[str, Any] | None:
    lowered = {n.lower() for n in names if n}
    for p in report["players"]:
        if p["name"].lower() in lowered:
            return p
    for p in report["players"]:  # el nombre del ranking puede tener prefijo de clan
        if any(p["name"].lower() in n or n in p["name"].lower() for n in lowered):
            return p
    return None


def _aoe_ms(match_id: int, profile_id: int) -> bytes:
    url = AOE_MS.format(match=match_id, profile=profile_id)
    request = urllib.request.Request(url, headers={"User-Agent": companion.USER_AGENT})
    with urllib.request.urlopen(request, timeout=120) as response:
        blob = response.read(MAX_REPLAY + 1)
    if blob[:2] != b"PK":
        raise community.ReplayNotAvailableError("Respuesta inesperada de aoe.ms.")
    with zipfile.ZipFile(io.BytesIO(blob)) as archive:
        members = [i for i in archive.infolist() if i.filename.lower().endswith(".aoe2record")]
        if not members or members[0].file_size > MAX_REPLAY:
            raise community.ReplayNotAvailableError("El zip no tiene una replay válida.")
        return archive.read(members[0])


def download(match_id: int, profile_id: int) -> bytes:
    try:
        return community.download_replay(match_id, profile_id, cache=False)
    except community.CommunityError:
        return _aoe_ms(match_id, profile_id)


def write_knowledge(rows: list[dict[str, Any]], knowledge: Path, resumen: Path) -> None:
    def col(key: str, src: list[dict[str, Any]] | None = None) -> list[Any]:
        return [r.get(key) for r in (src or rows)]

    eco = lambda name: [r["eco"].get(name) for r in rows]  # noqa: E731
    vils10 = [r["vils_by_min"][9] for r in rows if r.get("vils_by_min") and len(r["vils_by_min"]) >= 10]
    fc = [r for r in rows if r["castle"] and r["feudal"] and r["castle"] - r["feudal"] < 180]
    pros = sorted({r["pro"] for r in rows})
    maps = sorted({r["map"] for r in rows if r["map"]})

    lines = [
        "# Referencias de jugadores PRO (generado por AoE2 Trainer)",
        f"# Fecha: {date.today().isoformat()}. Fuente: {len(rows)} replays 1v1 Random Map de {len(pros)} jugadores del top del ranking.",
        "# Los tiempos son de juego. Aldeanos = encolados (cota superior de los producidos). Valores bajos (14-16 antes del clic a Feudal) corresponden a builds agresivos (rush) que hacen clic antes; 19-22 es el build estándar.",
        "",
        "## Referencias PRO: tiempos de edad [pro, pros, profesionales, referencia, comparar, feudal, castillos, imperial, tiempo, tarde, edad]",
        f"Datos de {len(rows)} partidas recientes de: {', '.join(pros)}.",
    ]
    for line in (
        stat_line(col("feudal_click"), "Clic a Feudal"),
        stat_line(col("feudal"), "Llegada a Feudal"),
        stat_line(col("castle"), "Llegada a Castillos"),
        stat_line(col("imperial"), "Llegada a Imperial (en las partidas que llegaron)"),
    ):
        if line:
            lines.append(line)
    lines += [
        "- Interpretación: estos son tiempos del top mundial. Un jugador intermedio no tiene que igualarlos;",
        "  sirven como techo de referencia. Cuanto menor la diferencia, mejor la economía y la producción de aldeanos.",
        "",
        "## Referencias PRO: aldeanos [pro, pros, aldeano, aldeanos, centro urbano, tc, idle, produccion, referencia, comparar]",
    ]
    for line in (
        stat_line(col("vils_before_feudal"), "Aldeanos encolados antes del clic a Feudal", clock=False),
        stat_line(vils10, "Aldeanos encolados al minuto 10", clock=False),
    ):
        if line:
            lines.append(line)
    lines += [
        "- Un TC sin pausas produce un aldeano cada 25 segundos. Si al minuto 10 tenés muchos menos aldeanos que esta",
        "  referencia, la causa principal es TC idle o bloqueo de población.",
        "",
        "## Referencias PRO: tecnologías de economía [pro, pros, loom, telar, economia, tecnologias, mejoras, hacha, carretilla, collera, wheelbarrow, referencia]",
    ]
    for name, label in (
        ("Loom", "Telar (Loom)"),
        ("Double-Bit Axe", "Hacha de doble filo (Double-Bit Axe)"),
        ("Horse Collar", "Collera (Horse Collar)"),
        ("Wheelbarrow", "Carretilla (Wheelbarrow)"),
        ("Bow Saw", "Sierra de arco (Bow Saw)"),
        ("Gold Mining", "Minería de oro (Gold Mining)"),
        ("Heavy Plow", "Arado pesado (Heavy Plow)"),
        ("Hand Cart", "Carro de mano (Hand Cart)"),
    ):
        line = stat_line(eco(name), f"{label}: clic de investigación")
        if line:
            lines.append(line)
    if len(fc) >= 2:
        lines += [
            "",
            "## Referencias PRO: Fast Castle [fast castle, fc, castillos rapido, boom, pro, pros]",
            f"- En {len(fc)} de {len(rows)} partidas el pro pasó de Feudal a Castillos en menos de 3 minutos (estilo fast castle).",
        ]
        line = stat_line(col("castle", fc), "Llegada a Castillos en esas partidas")
        if line:
            lines.append(line)
    lines += ["", "## Partidas PRO analizadas [pro, pros, partidas, ejemplos, civilizacion, civ, mapa]", f"Mapas: {', '.join(maps)}."]
    for r in rows:
        res = "ganó" if r["won"] else "perdió" if r["won"] is False else "?"
        lines.append(
            f"- {r['pro']} ({r['civ']}) vs {r['rival_civ']} en {r['map']}, {res}: "
            f"Feudal {fmt(r['feudal'])}, Castillos {fmt(r['castle'])}, Imperial {fmt(r['imperial'])}, "
            f"aldeanos antes del clic a Feudal: {r['vils_before_feudal'] if r['vils_before_feudal'] is not None else '-'}."
        )
    knowledge.parent.mkdir(parents=True, exist_ok=True)
    resumen.parent.mkdir(parents=True, exist_ok=True)
    knowledge.write_text("\n".join(lines) + "\n", encoding="utf-8")
    resumen.write_text(json.dumps(rows, ensure_ascii=False, indent=1), encoding="utf-8")


class ProsUpdater:
    def __init__(
        self,
        fetch_replay: Callable[[int, int], bytes] = download,
        analyze: Callable[[bytes], dict[str, Any]] = analyze_bytes,
        base: Path | None = None,
        pause: float = 1.0,
    ) -> None:
        self._fetch = fetch_replay
        self._analyze = analyze
        self._base = base
        self._pause = pause
        self._lock = threading.Lock()
        self._cancel = threading.Event()
        self._thread: threading.Thread | None = None
        self.state: dict[str, Any] = {"state": "idle", "message": None, "players": 0, "players_done": 0, "matches": 0, "log": []}

    def _path(self, *parts: str) -> Path:
        return (self._base.joinpath(*parts) if self._base else data_path(*parts))

    def status(self) -> dict[str, Any]:
        with self._lock:
            return json.loads(json.dumps(self.state))

    def start(self, top: int = 10, per_player: int = 5) -> dict[str, Any]:
        with self._lock:
            if self._thread and self._thread.is_alive():
                raise RuntimeError("Ya se están actualizando las referencias.")
            self._cancel.clear()
            self.state = {"state": "running", "message": None, "players": top, "players_done": 0, "matches": 0, "log": []}
            self._thread = threading.Thread(target=self._run, args=(top, per_player), name="pros", daemon=True)
            self._thread.start()
        return self.status()

    def cancel(self) -> None:
        self._cancel.set()

    def wait(self, timeout: float | None = None) -> None:
        if self._thread:
            self._thread.join(timeout)

    def _log(self, text: str) -> None:
        with self._lock:
            self.state["log"] = (self.state["log"] + [text])[-40:]

    def _run(self, top: int, per_player: int) -> None:
        try:
            rows = self._collect(top, per_player)
            if self._cancel.is_set():
                self._finish("cancelled", "Actualización detenida. Las referencias anteriores siguen igual.")
                return
            if len(rows) < 3:
                self._finish("error", "No se pudieron analizar suficientes partidas. Probá más tarde.")
                return
            write_knowledge(rows, self._path("knowledge", "pros.md"), self._path("pros", "resumen.json"))
            self._finish("done", f"Referencias actualizadas con {len(rows)} partidas de {len({r['pro'] for r in rows})} jugadores.")
        except companion.CompanionError as exc:
            self._finish("error", str(exc))
        except Exception as exc:  # noqa: BLE001 - se informa en el estado
            self._finish("error", f"No se pudieron actualizar las referencias: {exc}")

    def _finish(self, state: str, message: str) -> None:
        with self._lock:
            self.state["state"] = state
            self.state["message"] = message

    def _collect(self, top: int, per_player: int) -> list[dict[str, Any]]:
        replays = self._path("pros", "replays")
        analyses = self._path("pros", "analisis")
        replays.mkdir(parents=True, exist_ok=True)
        analyses.mkdir(parents=True, exist_ok=True)
        rows: list[dict[str, Any]] = []
        for pro in companion.recommended_pros("rm_1v1", limit=top):
            if self._cancel.is_set():
                break
            self._log(f"#{pro['rank']} {pro['name']} ({pro['rating']})")
            try:
                recent = [
                    m for m in companion.matches([pro["profile_id"]], "rm_1v1") if len(m["players"]) == 2
                ][:per_player]
            except companion.CompanionError as exc:
                self._log(f"  no se pudieron leer sus partidas: {exc}")
                recent = []
            for match in recent:
                if self._cancel.is_set():
                    break
                row = self._row(pro, match, replays, analyses)
                if row:
                    rows.append(row)
                    with self._lock:
                        self.state["matches"] = len(rows)
            with self._lock:
                self.state["players_done"] += 1
        return rows

    def _row(self, pro: dict[str, Any], match: dict[str, Any], replays: Path, analyses: Path) -> dict[str, Any] | None:
        mid = match["match_id"]
        me = next((p for p in match["players"] if p["profile_id"] == pro["profile_id"]), None)
        rival = next((p for p in match["players"] if p["profile_id"] != pro["profile_id"]), None)
        if not me:
            return None
        cache = analyses / f"{mid}.json"
        try:
            report = json.loads(cache.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            path = replays / f"{mid}.aoe2record"
            try:
                data = path.read_bytes() if path.is_file() else self._fetch(mid, pro["profile_id"])
                if not path.is_file():
                    path.write_bytes(data)
                    time.sleep(self._pause)  # no saturar los servidores
                report = self._analyze(data)
            except (community.CommunityError, ReplayError, OSError) as exc:
                self._log(f"  partida {mid}: {exc}")
                return None
            cache.write_text(json.dumps(report, ensure_ascii=False), encoding="utf-8")
        player = pick_player(report, {pro["name"], me["name"]})
        if not player:
            self._log(f"  partida {mid}: no encontré a {pro['name']} en la replay")
            return None
        row = {
            "pro": pro["name"],
            "rating": pro["rating"],
            "match_id": mid,
            "map": match["map"],
            "civ": me["civ_name"],
            "civ_replay": player["civilization"],
            "rival": rival["name"] if rival else None,
            "rival_civ": rival["civ_name"] if rival else None,
            "won": me["won"],
            "feudal_click": player["ages"]["feudal"]["clicked_s"],
            "feudal": player["ages"]["feudal"]["reached_s"],
            "castle": player["ages"]["castle"]["reached_s"],
            "imperial": player["ages"]["imperial"]["reached_s"],
            "vils_before_feudal": player["villagers_queued_before_feudal_click"],
            "vils_by_min": player["villagers_queued_by_minute"],
            "eco": {t["name"]: t["time_s"] for t in player["eco_techs"]},
            "complete": report["data_quality"]["commands_complete"],
        }
        self._log(f"  {mid} {match['map']} {me['civ_name']}: Feudal {fmt(row['feudal'])}, Castillos {fmt(row['castle'])}")
        return row
