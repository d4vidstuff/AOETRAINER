"""Servicio que captura la barra superior del juego y la lee en segundo plano.

El overlay consulta `GET /hud` cada medio segundo. La captura arranca con la primera
consulta y se detiene sola si nadie consulta durante 10 segundos, para no gastar CPU
cuando el overlay está cerrado.

Lo que no se reconoce se guarda como muestra en %LOCALAPPDATA%\\AOETRAINER\\hud, para
sumar plantillas más adelante. Los dígitos del reloj que se aprenden durante la partida
se guardan en el mismo lugar y se usan en las partidas siguientes.
"""

from __future__ import annotations

import hashlib
import json
import os
import struct
import sys
import threading
import time
import zlib
from datetime import datetime
from pathlib import Path
from typing import Callable, Protocol

from . import hud, hud_age
from .hud import Frame, HudReading, Template, read_hud, template_to_data, templates_from_data
from .hud_clock import ClockTracker
from .hud_glyphs import GLYPHS


def default_capture() -> Capture:
    # En Windows se busca la ventana del juego (ver capture_win.py).
    from .capture_win import default_capture as factory

    return factory()

INTERVAL = 0.5
IDLE_TIMEOUT = 10.0
SCREEN_REFRESH = 10.0
BLACK_LIMIT = 25
MAX_SAMPLES = 400
SAMPLE_DUPLICATE = 0.985
GROUP_SIMILARITY = 0.95
MAX_GROUPS = 40
TEACH_PER_GROUP = 5
TEACHABLE = set("0123456789/")


def data_dir() -> Path:
    base = os.environ.get("LOCALAPPDATA") or os.path.join(Path.home(), ".local", "state")
    return Path(base) / "AOETRAINER" / "hud"


class Capture(Protocol):
    size: tuple[int, int]

    def grab(self) -> Frame: ...

    def close(self) -> None: ...


class ScreenCapture:
    """Captura la franja superior del monitor principal con mss (GDI en Windows)."""

    def __init__(self) -> None:
        import mss

        self._sct = mss.mss()
        monitor = self._sct.monitors[1]
        self._monitor = monitor
        self.size = (int(monitor["width"]), int(monitor["height"]))
        self.source = "monitor"
        self.info = {"source": "monitor", "method": "pantalla (monitor principal)"}

    def grab(self) -> Frame:
        region = {
            "left": self._monitor["left"],
            "top": self._monitor["top"],
            "width": min(hud.STRIP_WIDTH, self.size[0]),
            "height": min(hud.STRIP_HEIGHT, self.size[1]),
        }
        shot = self._sct.grab(region)
        return Frame(shot.width, shot.height, shot.bgra, "BGRA")

    def close(self) -> None:
        self._sct.close()


# Con tantos campos leídos se da por buena la forma de barra actual sin probar las otras.
FIELDS_FOR_SURE = 8


def _fields_read(reading: HudReading) -> int:
    return sum(1 for field in reading.fields.values() if field.text)


# Campos cuyo dibujo se compara entre lecturas: aunque no se reconozcan los números, si el
# dibujo cambia es que cambió la cantidad (lo usa el aviso de centro urbano sin producir).
SIGNATURE_FIELDS = ("villagers", "population")


def field_signature(reading: hud.FieldReading | None) -> str | None:
    """Huella corta del dibujo de un campo; None si no hay nada dibujado."""
    if reading is None or not reading.matches:
        return None
    shape = [(m.glyph.width, m.glyph.height, tuple(round(v, 1) for v in m.glyph.grid)) for m in reading.matches]
    return hashlib.sha1(repr(shape).encode()).hexdigest()[:12]


# Escudo de la edad (el número romano en el círculo, al lado del nombre de la edad). Cambia
# recién cuando se llega a la edad nueva.
def age_emblem(frame: hud.Frame) -> dict:
    """Número romano de la edad (I, II, III, IV) y la edad que corresponde; None si no se ve."""
    if frame.width < hud_age.AGE_EMBLEM_BOX[2] or frame.height < hud_age.AGE_EMBLEM_BOX[3]:
        return {"numeral": None, "age": None, "strokes": None}
    return hud_age.classify(frame.whiteness(hud_age.AGE_EMBLEM_BOX))


# Recorte del escudo y el nombre de la edad que se guarda como muestra.
EMBLEM_SAMPLE_BOX = (560, 0, 800, 50)
# Muestras del escudo por sesión: una por número reconocido y unas pocas sin reconocer.
UNKNOWN_EMBLEM_SAMPLES = 5
UNKNOWN_EMBLEM_EVERY_S = 60.0


def known_digits(templates: list[Template]) -> dict[str, str]:
    fonts: dict[str, set[str]] = {}
    for template in templates:
        fonts.setdefault(template.font, set()).add(template.label)
    return {font: "".join(sorted(labels)) for font, labels in sorted(fonts.items())}


def png_bytes(frame: Frame) -> bytes:
    """PNG RGB sin dependencias (para las muestras de la barra)."""
    c = frame.channels
    red, blue = (2, 0) if frame.order == "BGRA" else (0, 2)
    raw = bytearray()
    for y in range(frame.height):
        raw.append(0)
        row = frame.data[y * frame.width * c : (y + 1) * frame.width * c]
        for x in range(frame.width):
            raw += bytes((row[x * c + red], row[x * c + 1], row[x * c + blue]))

    def chunk(kind: bytes, body: bytes) -> bytes:
        return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body) & 0xFFFFFFFF)

    header = struct.pack(">IIBBBBB", frame.width, frame.height, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b"")


class HudService:
    def __init__(
        self,
        capture_factory: Callable[[], Capture] | None = None,
        clock: Callable[[], float] = time.monotonic,
        directory: Path | None = None,
        interval: float = INTERVAL,
        idle_timeout: float = IDLE_TIMEOUT,
    ) -> None:
        self._capture_factory = capture_factory or default_capture
        self._clock = clock
        self._directory = directory or data_dir()
        self._interval = interval
        self._idle_timeout = idle_timeout
        self._lock = threading.Lock()
        self._thread: threading.Thread | None = None
        self._last_access = 0.0
        self._last_frame: Frame | None = None
        # Forma de la barra que se está leyendo: "default" o "serif" (ver hud.PROFILES).
        self.profile = "default"
        self._tracker = ClockTracker()
        self._base = templates_from_data(GLYPHS)
        self._learned = self._load_learned()
        self._samples_lock = threading.Lock()
        self._sample_grids: list[tuple[float, ...]] = [
            hud._grid(item["pixels"], 0, 0, item["w"] - 1, item["h"] - 1) for item in self._read_samples()
        ]
        self._state: dict = self._empty_state("starting", "Buscando la partida…")
        # Muestras del escudo de la edad guardadas en esta sesión.
        self._emblems_saved: set[str] = set()
        self._unknown_emblems = 0
        self._last_unknown_emblem = float("-inf")

    # --- plantillas aprendidas ---

    @property
    def templates(self) -> list[Template]:
        return self._base + list(self._learned)

    def _learned_path(self) -> Path:
        return self._directory / "learned-glyphs.json"

    def _load_learned(self) -> list[Template]:
        try:
            data = json.loads(self._learned_path().read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return []
        if data.get("screen") != list(hud.SCREEN_SIZE):
            return []
        return templates_from_data(data)

    def _save_learned(self) -> None:
        fonts: dict[str, list[dict]] = {}
        for template in self._learned:
            fonts.setdefault(template.font, []).append(template_to_data(template))
        try:
            self._directory.mkdir(parents=True, exist_ok=True)
            path = self._learned_path()
            tmp = path.with_suffix(".tmp")
            tmp.write_text(json.dumps({"version": 1, "screen": list(hud.SCREEN_SIZE), "fonts": fonts}), encoding="utf-8")
            os.replace(tmp, path)
        except OSError:
            pass

    # --- estado ---

    def _empty_state(self, status: str, message: str | None) -> dict:
        return {
            "status": status,
            "message": message,
            "screen": None,
            "clock": {"seconds": None, "text": None, "speed": None, "paused": False, "source": None},
            "resources": {name: None for name in hud.RESOURCES},
            "population": None,
            "villagers": None,
            "gatherers": {name: None for name in hud.RESOURCES},
            "idle": None,
            "has_idle": None,
            "signatures": {name: None for name in SIGNATURE_FIELDS},
            "age": {"numeral": None, "age": None, "strokes": None},
            "known_digits": known_digits(self.templates),
            "learned_digits": "",
            "problem": None,
            "diagnostics": None,
            "updated_at": None,
        }

    def snapshot(self, speed_hint: float | None = None) -> dict:
        """Última lectura. También mantiene viva la captura."""
        with self._lock:
            self._last_access = self._clock()
            if speed_hint is not None and 0.5 <= speed_hint <= 3.0:
                self._tracker.speed_hint = speed_hint
            if self._thread is None or not self._thread.is_alive():
                self._thread = threading.Thread(target=self._run, name="hud-reader", daemon=True)
                self._thread.start()
            state = json.loads(json.dumps(self._state))
        if state["updated_at"] is not None:
            state["frame_age"] = round(self._clock() - state.pop("updated_at"), 2)
        else:
            state.pop("updated_at")
            state["frame_age"] = None
        return state

    def strip_png(self) -> bytes | None:
        """La última franja capturada (para el diagnóstico)."""
        with self._lock:
            frame = self._last_frame
        return png_bytes(frame) if frame is not None and frame.width > 1 else None

    def save_strip(self) -> Path | None:
        """Guarda la última franja capturada como PNG (no incluye nombres de jugadores)."""
        with self._lock:
            frame = self._last_frame
        if frame is None:
            return None
        self._directory.mkdir(parents=True, exist_ok=True)
        path = self._directory / f"barra-{datetime.now():%Y%m%d-%H%M%S}.png"
        path.write_bytes(png_bytes(frame))
        return path

    # --- captura ---

    def _run(self) -> None:
        capture: Capture | None = None
        opened_at = 0.0
        try:
            while self._clock() - self._last_access < self._idle_timeout:
                now = self._clock()
                try:
                    if capture is None or now - opened_at > SCREEN_REFRESH:
                        # Se vuelve a abrir cada tanto: la resolución cambia si el juego
                        # pasa a pantalla completa con otra resolución.
                        if capture is not None:
                            capture.close()
                        capture = self._capture_factory()
                        opened_at = now
                    frame = capture.grab()
                    state = self.process(frame, capture.size, now, getattr(capture, "info", None) or getattr(capture, "source", "window"))
                except Exception as exc:  # noqa: BLE001 - la captura no debe tirar el núcleo
                    capture = None
                    state = self._empty_state("unavailable", f"No se pudo capturar la pantalla: {exc}")
                    state["problem"] = "error"
                with self._lock:
                    self._state = state
                time.sleep(self._interval)
        finally:
            if capture is not None:
                try:
                    capture.close()
                except Exception:  # noqa: BLE001
                    pass

    def process(self, frame: Frame, screen: tuple[int, int], now: float, info: dict | str | None = None) -> dict:
        # `info` describe cómo se capturó (ver capture_win.py); un texto es solo la fuente.
        capture = dict(info) if isinstance(info, dict) else {"source": info or "window"}
        source = capture.get("source", "window")
        brightness = frame.max_brightness()
        with self._lock:
            self._last_frame = frame

        def diagnostics(reading: HudReading | None = None) -> dict:
            return {
                "capture": capture,
                "size": list(screen),
                "brightness": brightness,
                # Corrección de blancos aplicada (rojo, verde, azul); None si la imagen ya estaba bien.
                "white_balance": [round(g, 2) for g in frame.gains] if frame.gains else None,
                "read_fields": sorted(n for n, f in reading.fields.items() if f.text) if reading else [],
            }

        def problem(code: str, status: str, message: str, reading: HudReading | None = None) -> dict:
            state = self._empty_state(status, message)
            state["screen"] = list(screen)
            state["problem"] = code
            state["diagnostics"] = diagnostics(reading)
            return state

        if capture.get("minimized"):
            return problem(
                "minimized",
                "no_image",
                "El juego está minimizado. Volvé a la partida: la lectura sigue sola.",
            )
        if brightness < BLACK_LIMIT:
            tried = "copiando la pantalla y pidiéndole la imagen a la ventana" if capture.get("window_brightness") is not None else "copiando la pantalla"
            return problem(
                "black",
                "no_image",
                f"Encuentro el juego pero la imagen sale negra (probé {tried}). Pasa con Pantalla completa "
                "exclusiva: poné Pantalla completa en ventana o Ventana (Opciones → Gráficos → Modo de pantalla). "
                "Si ya está así, apagá \"Optimizaciones para juegos en ventana\" (Windows: Configuración → "
                "Pantalla → Gráficos) y reiniciá el juego.",
            )

        reading = self._read(frame)
        if not reading.in_game:
            if source == "monitor" and sys.platform == "win32":
                # No apareció la ventana del juego: se miró la esquina del monitor principal.
                return problem(
                    "no_window",
                    "no_game",
                    "No encuentro la ventana de Age of Empires II. Abrí el juego; si ya está abierto, que no esté "
                    "minimizado ni en otro escritorio virtual.",
                    reading,
                )
            if tuple(screen) != hud.SCREEN_SIZE:
                # La lectura está calibrada para 1920 × 1080: con otro tamaño se intenta igual (en
                # Ventana maximizada la barra suele quedar igual), pero si no se ve, se avisa.
                return problem(
                    "resolution",
                    "unsupported_resolution",
                    f"El juego se ve en {screen[0]} × {screen[1]} y la lectura está hecha para 1920 × 1080. "
                    "Poné el juego a 1920 × 1080 en Pantalla completa en ventana (o la ventana maximizada en un "
                    "monitor de 1920 × 1080).",
                    reading,
                )
            return problem(
                "no_bar",
                "no_game",
                "Veo el juego pero no reconozco la barra de arriba de una partida. Si estás en el menú o cargando, "
                "es normal. Si estás jugando: revisá que el tamaño de la interfaz del juego esté en el de fábrica "
                "(Opciones → Interfaz) y mirá la imagen del diagnóstico.",
                reading,
            )

        clock_field = reading.fields["clock"]
        if clock_field.matches:
            signature = repr([(m.glyph.x0, m.glyph.y0, m.glyph.x1, m.glyph.y1, m.glyph.grid) for m in clock_field.matches])
            self._tracker.observe_signature(signature.encode(), now)
        learned_before = len(self._tracker.learned)
        self._tracker.font = {r.name: r for r in hud.PROFILES[self.profile]}["clock"].font
        clock = self._tracker.update(clock_field.matches, now, self.templates)
        if len(self._tracker.learned) > learned_before:
            self._learned.extend(self._tracker.learned[learned_before:])
            self._save_learned()
        self._save_unknown(reading)
        emblem = age_emblem(frame)
        self._save_emblem(frame, emblem, now)

        return {
            "status": "reading",
            "message": None,
            "screen": list(screen),
            "clock": {
                "seconds": round(clock.seconds, 2) if clock.seconds is not None else None,
                "text": clock.text,
                "speed": clock.speed,
                "paused": clock.paused,
                "source": clock.source,
            },
            "resources": reading.resources,
            "population": (
                {"current": reading.population[0], "cap": reading.population[1]} if reading.population else None
            ),
            "villagers": reading.villagers,
            "gatherers": reading.gatherers,
            "idle": reading.idle,
            "has_idle": reading.has_idle,
            "signatures": {name: field_signature(reading.fields.get(name)) for name in SIGNATURE_FIELDS},
            "age": emblem,
            "known_digits": known_digits(self.templates),
            "learned_digits": "".join(sorted({t.label for t in self._learned})),
            "problem": None,
            "profile": self.profile,
            "diagnostics": diagnostics(reading),
            "updated_at": now,
        }

    def _save_emblem(self, frame: Frame, emblem: dict, now: float) -> None:
        """Guarda el escudo la primera vez que se ve cada número y, de a poco, los que no se reconocen.

        Sirven para revisar la lectura de la edad con capturas reales (escudo-*.png).
        """
        numeral = emblem.get("numeral")
        if numeral is not None:
            if numeral in self._emblems_saved:
                return
            self._emblems_saved.add(numeral)
            name = numeral
        else:
            if self._unknown_emblems >= UNKNOWN_EMBLEM_SAMPLES or now - self._last_unknown_emblem < UNKNOWN_EMBLEM_EVERY_S:
                return
            self._unknown_emblems += 1
            self._last_unknown_emblem = now
            name = "desconocido"
        x0, y0, x1, y1 = EMBLEM_SAMPLE_BOX
        if frame.width < x1 or frame.height < y1:
            return
        try:
            self._directory.mkdir(parents=True, exist_ok=True)
            path = self._directory / f"escudo-{name}-{datetime.now():%Y%m%d-%H%M%S-%f}.png"
            path.write_bytes(png_bytes(frame.crop(EMBLEM_SAMPLE_BOX)))
        except OSError:
            pass

    def _samples_path(self) -> Path:
        return self._directory / "muestras.jsonl"

    def _read_samples(self) -> list[dict]:
        try:
            lines = self._samples_path().read_text(encoding="utf-8").splitlines()
        except OSError:
            return []
        items = []
        for line in lines:
            try:
                item = json.loads(line)
                if item["w"] > 0 and item["h"] > 0 and len(item["pixels"]) == item["h"]:
                    items.append(item)
            except (ValueError, KeyError, TypeError):
                continue
        return items

    def _read(self, frame: Frame) -> HudReading:
        """Lee con cada forma de barra y se queda con la que lee más campos (a igualdad, la de
        la vez anterior). Una barra leída con la forma equivocada lee pocos números sueltos."""
        best_name = self.profile
        best = read_hud(frame, self.templates, hud.PROFILES[self.profile])
        best_count = _fields_read(best)
        if best.in_game and best_count >= FIELDS_FOR_SURE:
            return best
        for name, regions in hud.PROFILES.items():
            if name == self.profile:
                continue
            reading = read_hud(frame, self.templates, regions)
            count = _fields_read(reading)
            if reading.in_game and (not best.in_game or count > best_count):
                best_name, best, best_count = name, reading, count
        self.profile = best_name
        return best

    def _save_unknown(self, reading: HudReading) -> None:
        """Guarda los caracteres que no se reconocieron (sin repetir) para enseñárselos después."""
        new_lines = []
        with self._samples_lock:
            for name, field in reading.fields.items():
                region = {r.name: r for r in hud.PROFILES[self.profile]}[name]
                for match in field.unknown:
                    grid = match.glyph.grid
                    if len(self._sample_grids) >= MAX_SAMPLES:
                        break
                    if any(hud._similarity(grid, seen) >= SAMPLE_DUPLICATE for seen in self._sample_grids):
                        continue
                    self._sample_grids.append(grid)
                    new_lines.append(
                        json.dumps(
                            {
                                "font": region.font,
                                "region": name,
                                "best": match.best,
                                "score": round(match.score, 3),
                                "w": match.glyph.width,
                                "h": match.glyph.height,
                                "pixels": match.glyph.pixels,
                            }
                        )
                    )
            if not new_lines:
                return
            try:
                self._directory.mkdir(parents=True, exist_ok=True)
                with open(self._samples_path(), "a", encoding="utf-8") as handle:
                    handle.write("\n".join(new_lines) + "\n")
            except OSError:
                pass

    # --- enseñar dígitos desde la app ---

    def _groups(self) -> list[dict]:
        groups: list[dict] = []
        for item in self._read_samples():
            grid = hud._grid(item["pixels"], 0, 0, item["w"] - 1, item["h"] - 1)
            for group in groups:
                if group["font"] == item["font"] and hud._similarity(group["grid"], grid) >= GROUP_SIMILARITY:
                    group["items"].append(item)
                    break
            else:
                digest = hashlib.sha1(f"{item['font']}:{item['pixels']}".encode()).hexdigest()[:12]
                groups.append({"id": digest, "font": item["font"], "grid": grid, "items": [item]})
        return groups

    def unknown_groups(self) -> dict:
        """Caracteres sin reconocer, agrupados por forma, para que el usuario diga cuál es."""
        with self._samples_lock:
            groups = self._groups()
        groups.sort(key=lambda g: len(g["items"]), reverse=True)
        return {
            "groups": [
                {
                    "id": g["id"],
                    "font": g["font"],
                    "regions": sorted({item["region"] for item in g["items"]}),
                    "count": len(g["items"]),
                    "width": g["items"][0]["w"],
                    "height": g["items"][0]["h"],
                    "pixels": g["items"][0]["pixels"],
                    "best": g["items"][0].get("best"),
                }
                for g in groups[:MAX_GROUPS]
            ],
            "known_digits": known_digits(self.templates),
            "learned_digits": "".join(sorted({t.label for t in self._learned})),
            "profile": self.profile,
        }

    def teach(self, group_id: str, label: str) -> dict:
        """Agrega como plantilla el grupo con la etiqueta dada ("" para descartarlo)."""
        if label and label not in TEACHABLE:
            raise ValueError("Escribí un dígito del 0 al 9 o una barra (/).")
        with self._samples_lock:
            groups = self._groups()
            group = next((g for g in groups if g["id"] == group_id), None)
            if group is None:
                raise KeyError(group_id)
            if label:
                for item in group["items"][:TEACH_PER_GROUP]:
                    grid = hud._grid(item["pixels"], 0, 0, item["w"] - 1, item["h"] - 1)
                    self._learned.append(Template(label, group["font"], item["w"], item["h"], grid))
                self._save_learned()
            remaining = [item for g in groups if g["id"] != group_id for item in g["items"]]
            self._write_samples(remaining)
        return self.unknown_groups()

    def forget_learned(self) -> dict:
        """Borra lo aprendido (si se enseñó un dígito equivocado)."""
        self._learned.clear()
        self._tracker.learned.clear()
        try:
            self._learned_path().unlink()
        except OSError:
            pass
        return self.unknown_groups()

    def _write_samples(self, items: list[dict]) -> None:
        self._sample_grids = [hud._grid(i["pixels"], 0, 0, i["w"] - 1, i["h"] - 1) for i in items]
        try:
            self._directory.mkdir(parents=True, exist_ok=True)
            path = self._samples_path()
            tmp = path.with_suffix(".tmp")
            tmp.write_text("".join(json.dumps(i) + "\n" for i in items), encoding="utf-8")
            os.replace(tmp, path)
        except OSError:
            pass
