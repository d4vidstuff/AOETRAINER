"""Lectura de la barra superior de Age of Empires II: DE.

Funciona sobre una captura de la franja superior de la pantalla (1110 x 50 píxeles en
1920 x 1080). Lee:

- recursos (madera, comida, oro, piedra) y población, con la fuente grande;
- aldeanos por recurso, aldeanos totales y aldeanos ociosos, con la fuente chica;
- el reloj de la partida ("00:02:03"), con la fuente del reloj (la misma tipografía que
  los recursos, más grande).

Los dígitos son blancos puros (valores >= 230) sobre fondo oscuro; los íconos y la madera
del marco son grises o de color, por eso se separan con un umbral de brillo y saturación.
Cada dígito se reconoce comparando su forma, reducida a una grilla de 6 x 9, con
plantillas sacadas de capturas reales. Un dígito que no se parece lo suficiente a ninguna
plantilla queda sin leer: es preferible no mostrar un número a mostrar uno equivocado.
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass, field

SCREEN_SIZE = (1920, 1080)
# Franja que se captura: desde la esquina superior izquierda.
STRIP_WIDTH = 1110
STRIP_HEIGHT = 50

BRIGHT = 200  # píxeles que forman el trazo del texto
INK = 110  # valores menores no cuentan para la forma (fondo y bordes)
MAX_CHROMA = 60  # el texto es blanco o gris claro, sin color
# Balance de blancos: el texto de la barra es blanco puro en una captura normal. Si el más
# brillante sale más oscuro o teñido (brillo o gamma del juego, perfil de color, filtros de la
# placa de video, HDR), se lo lleva de vuelta a blanco antes de leer.
WHITE_SAMPLE = 0.02  # fracción más brillante de las zonas de números que se toma como "blanco"
MIN_WHITE_REFERENCE = 110  # más oscuro que esto no es texto: no se corrige (menú, carga)
MAX_GAIN = 2.2
GRID_W = 6
GRID_H = 9

# Aceptación: similitud mínima con la mejor plantilla y diferencia con la segunda.
MIN_SCORE = 0.93
MIN_MARGIN = 0.02
# Plantillas de otra fuente (la del reloj sirve para los recursos y al revés).
CROSS_FONT_PENALTY = 0.02
MAX_ASPECT_DIFF = 0.22


@dataclass(frozen=True)
class Region:
    name: str
    font: str  # big | small | clock (y serif_big | serif_small | serif_clock)
    box: tuple[int, int, int, int]  # x0, y0, x1, y1 (x1 e y1 excluidos)
    # white: brillo de los píxeles sin color (texto blanco). max: el canal más brillante (texto de
    # color, como los números amarillos o celestes de la barra con letra serif).
    mode: str = "white"
    # Brillo a partir del cual un píxel es trazo: un número, o "auto" (según el fondo de la zona,
    # para el número de población sobre el recuadro amarillo cuando falta casas).
    threshold: int | str = 200


RESOURCES = ("wood", "food", "gold", "stone")

REGIONS: tuple[Region, ...] = (
    Region("wood", "big", (46, 21, 104, 38)),
    Region("food", "big", (146, 21, 204, 38)),
    Region("gold", "big", (246, 21, 304, 38)),
    Region("stone", "big", (346, 21, 404, 38)),
    Region("population", "big", (446, 21, 522, 38)),
    Region("wood_villagers", "small", (26, 37, 54, 49)),
    Region("food_villagers", "small", (126, 37, 154, 49)),
    Region("gold_villagers", "small", (226, 37, 254, 49)),
    Region("stone_villagers", "small", (326, 37, 354, 49)),
    Region("villagers", "small", (426, 37, 454, 49)),
    Region("idle", "small", (536, 28, 558, 44)),
    Region("clock", "clock", (845, 6, 1000, 26)),
)

REGION_BY_NAME = {region.name: region for region in REGIONS}

# Barra con letra serif (Times): la ven algunos jugadores con otra configuración del juego. Los
# números chicos son de color y están un poco más arriba; el de ociosos va sobre una campana roja.
SERIF_REGIONS: tuple[Region, ...] = (
    Region("wood", "serif_big", (46, 19, 104, 38), "max", 160),
    Region("food", "serif_big", (146, 19, 204, 38), "max", 160),
    Region("gold", "serif_big", (246, 19, 304, 38), "max", 160),
    Region("stone", "serif_big", (346, 19, 404, 38), "max", 160),
    Region("population", "serif_big", (446, 19, 522, 40), "max", "auto"),
    Region("wood_villagers", "serif_small", (24, 32, 52, 48), "max", 150),
    Region("food_villagers", "serif_small", (124, 32, 152, 48), "max", 150),
    Region("gold_villagers", "serif_small", (224, 32, 252, 48), "max", 150),
    Region("stone_villagers", "serif_small", (324, 32, 352, 48), "max", 150),
    Region("villagers", "serif_small", (424, 32, 452, 48), "max", 150),
    Region("idle", "serif_small", (536, 20, 558, 40), "white", 180),
    Region("clock", "serif_clock", (845, 6, 1000, 26)),
)

# Formas de barra que se prueban, en orden.
PROFILES: dict[str, tuple[Region, ...]] = {"default": REGIONS, "serif": SERIF_REGIONS}


def is_clock_font(font: str) -> bool:
    return font in ("clock", "serif_clock")


class Frame:
    """Imagen en memoria. `order` indica el orden de los canales: BGRA (mss) o RGB/RGBA."""

    def __init__(self, width: int, height: int, data: bytes, order: str = "BGRA") -> None:
        if order not in ("BGRA", "RGBA", "RGB"):
            raise ValueError(f"Orden de canales no soportado: {order}")
        self.width = width
        self.height = height
        self.data = bytes(data)
        self.order = order
        self.channels = 3 if order == "RGB" else 4
        if len(self.data) < width * height * self.channels:
            raise ValueError("La imagen tiene menos datos que su tamaño")
        # Tablas de corrección por canal (rojo, verde, azul); None = sin corrección.
        self.gains: tuple[float, float, float] | None = None
        self._tables: tuple[bytes, bytes, bytes] | None = None

    def calibrate(self, boxes: list[tuple[int, int, int, int]]) -> tuple[float, float, float] | None:
        """Calcula la corrección de blancos con los píxeles más brillantes de `boxes`."""
        c = self.channels
        red, blue = (2, 0) if self.order == "BGRA" else (0, 2)
        pixels: list[tuple[int, int, int]] = []
        for x0, y0, x1, y1 in boxes:
            x1, y1 = min(x1, self.width), min(y1, self.height)
            for y in range(y0, y1):
                start = (y * self.width + x0) * c
                row = self.data[start : start + max(0, x1 - x0) * c]
                pixels.extend(zip(row[red::c], row[1::c], row[blue::c]))
        self.gains = None
        self._tables = None
        if not pixels:
            return None
        pixels.sort(key=lambda p: p[0] + p[1] + p[2], reverse=True)
        top = pixels[: max(10, int(len(pixels) * WHITE_SAMPLE))]
        reference = [sum(p[i] for p in top) / len(top) for i in range(3)]
        if min(reference) < MIN_WHITE_REFERENCE:
            return None
        gains = tuple(min(MAX_GAIN, max(1.0, 255 / value)) for value in reference)
        if all(g < 1.01 for g in gains):
            return None
        self.gains = gains  # type: ignore[assignment]
        self._tables = tuple(bytes(min(255, round(v * g)) for v in range(256)) for g in gains)  # type: ignore[assignment]
        return self.gains

    def region_values(self, region: "Region") -> list[list[int]]:
        """Valores de una zona listos para separar caracteres: el trazo queda en BRIGHT o más."""
        rows = self.whiteness(region.box) if region.mode == "white" else self.brightest(region.box)
        threshold = region.threshold
        if threshold == BRIGHT:
            return rows
        if threshold == "auto":
            # Fondo claro (recuadro amarillo): el fondo pasa a 0 y el texto, a BRIGHT o más.
            flat = sorted(v for row in rows for v in row)
            base = flat[len(flat) // 2] if flat else 0
            threshold = min(240, base + 30)
        else:
            base = int(threshold) - 60
        scale = BRIGHT / max(1, int(threshold) - base)
        return [[0 if v <= base else min(255, round((v - base) * scale)) for v in row] for row in rows]

    def brightest(self, box: tuple[int, int, int, int]) -> list[list[int]]:
        """El canal más brillante de cada píxel (texto de cualquier color), por fila."""
        x0, y0, x1, y1 = box
        x1 = min(x1, self.width)
        y1 = min(y1, self.height)
        c = self.channels
        red, blue = (2, 0) if self.order == "BGRA" else (0, 2)
        rows: list[list[int]] = []
        for y in range(y0, y1):
            start = (y * self.width + x0) * c
            row = self.data[start : start + (x1 - x0) * c]
            reds, greens, blues = row[red::c], row[1::c], row[blue::c]
            if self._tables is not None:
                reds = reds.translate(self._tables[0])
                greens = greens.translate(self._tables[1])
                blues = blues.translate(self._tables[2])
            rows.append([max(r, g, b) for r, g, b in zip(reds, greens, blues)])
        return rows

    def whiteness(self, box: tuple[int, int, int, int]) -> list[list[int]]:
        """Brillo de los píxeles sin color (0 si tienen color), por fila."""
        x0, y0, x1, y1 = box
        x1 = min(x1, self.width)
        y1 = min(y1, self.height)
        c = self.channels
        red, blue = (2, 0) if self.order == "BGRA" else (0, 2)
        rows: list[list[int]] = []
        for y in range(y0, y1):
            start = (y * self.width + x0) * c
            row = self.data[start : start + (x1 - x0) * c]
            reds, greens, blues = row[red::c], row[1::c], row[blue::c]
            if self._tables is not None:
                reds = reds.translate(self._tables[0])
                greens = greens.translate(self._tables[1])
                blues = blues.translate(self._tables[2])
            values = []
            for r, g, b in zip(reds, greens, blues):
                low = r if r < g else g
                if b < low:
                    low = b
                high = r if r > g else g
                if b > high:
                    high = b
                values.append(low if high - low <= MAX_CHROMA else 0)
            rows.append(values)
        return rows

    def max_brightness(self) -> int:
        c = self.channels
        return max(max(self.data[0::c]), max(self.data[1::c]), max(self.data[2::c]))

    def crop(self, box: tuple[int, int, int, int]) -> "Frame":
        x0, y0, x1, y1 = box
        c = self.channels
        out = bytearray()
        for y in range(y0, y1):
            start = (y * self.width + x0) * c
            out += self.data[start : start + (x1 - x0) * c]
        return Frame(x1 - x0, y1 - y0, bytes(out), self.order)


@dataclass
class Glyph:
    x0: int
    y0: int
    x1: int  # incluido
    y1: int  # incluido
    grid: tuple[float, ...]
    pixels: list[list[int]] = field(repr=False)

    @property
    def width(self) -> int:
        return self.x1 - self.x0 + 1

    @property
    def height(self) -> int:
        return self.y1 - self.y0 + 1


@dataclass(frozen=True)
class Template:
    label: str
    font: str
    width: int
    height: int
    grid: tuple[float, ...]


@dataclass
class Match:
    glyph: Glyph
    label: str | None  # None si no se aceptó
    best: str | None  # la plantilla más parecida, aunque no se haya aceptado
    score: float
    runner_up: float


def _components(values: list[list[int]]) -> list[list[tuple[int, int]]]:
    height = len(values)
    width = len(values[0]) if height else 0
    seen = [[False] * width for _ in range(height)]
    found = []
    for y in range(height):
        for x in range(width):
            if seen[y][x] or values[y][x] < BRIGHT:
                continue
            stack = [(x, y)]
            seen[y][x] = True
            pixels = []
            while stack:
                px, py = stack.pop()
                pixels.append((px, py))
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        nx, ny = px + dx, py + dy
                        if 0 <= nx < width and 0 <= ny < height and not seen[ny][nx] and values[ny][nx] >= BRIGHT:
                            seen[ny][nx] = True
                            stack.append((nx, ny))
            found.append(pixels)
    return found


def _grid(values: list[list[int]], x0: int, y0: int, x1: int, y1: int) -> tuple[float, ...]:
    """Reduce el recuadro a GRID_W x GRID_H promediando 4 x 4 muestras por celda."""
    width = x1 - x0 + 1
    height = y1 - y0 + 1
    cells = []
    for gy in range(GRID_H):
        for gx in range(GRID_W):
            total = 0
            for sy in range(4):
                y = y0 + min(height - 1, int((gy + (sy + 0.5) / 4) * height / GRID_H))
                for sx in range(4):
                    x = x0 + min(width - 1, int((gx + (sx + 0.5) / 4) * width / GRID_W))
                    v = values[y][x]
                    total += v if v >= INK else 0
            cells.append(total / 16)
    norm = math.sqrt(sum(v * v for v in cells)) or 1.0
    return tuple(round(v / norm, 4) for v in cells)


def extract_glyphs(values: list[list[int]]) -> list[Glyph]:
    """Separa los caracteres de una región, de izquierda a derecha.

    Se descartan los trazos que tocan el borde de la región (suelen ser íconos o
    adornos cortados) y se unen los que se superponen en horizontal (por ejemplo, los
    dos puntos de ":").
    """
    height = len(values)
    width = len(values[0]) if height else 0
    boxes = []
    for pixels in _components(values):
        xs = [p[0] for p in pixels]
        ys = [p[1] for p in pixels]
        box = [min(xs), min(ys), max(xs), max(ys)]
        if box[0] == 0 or box[1] == 0 or box[2] == width - 1 or box[3] == height - 1:
            continue
        boxes.append(box)
    boxes.sort()
    merged: list[list[int]] = []
    for box in boxes:
        if merged and box[0] <= merged[-1][2]:
            last = merged[-1]
            merged[-1] = [min(last[0], box[0]), min(last[1], box[1]), max(last[2], box[2]), max(last[3], box[3])]
        else:
            merged.append(box)
    glyphs = []
    for x0, y0, x1, y1 in merged:
        pixels = [row[x0 : x1 + 1] for row in values[y0 : y1 + 1]]
        glyphs.append(Glyph(x0, y0, x1, y1, _grid(values, x0, y0, x1, y1), pixels))
    return glyphs


def _similarity(a: tuple[float, ...], b: tuple[float, ...]) -> float:
    return sum(x * y for x, y in zip(a, b))


def compatible_fonts(font: str) -> tuple[str, ...]:
    # La fuente del reloj y la de los recursos son la misma tipografía en otro tamaño.
    if font == "big":
        return ("big", "clock")
    if font == "clock":
        return ("clock", "big")
    if font == "serif_big":
        return ("serif_big", "serif_clock", "serif_small")
    if font == "serif_clock":
        return ("serif_clock", "serif_big")
    if font == "serif_small":
        return ("serif_small", "serif_big")
    return (font,)


# Con letra serif hay menos muestras reales (el resto son dígitos dibujados con una Times):
# se acepta un parecido menor pero con más distancia al segundo.
SERIF_MIN_SCORE = 0.84
SERIF_MIN_MARGIN = 0.04


def classify(glyph: Glyph, font: str, templates: list[Template]) -> Match:
    # Los dos puntos del reloj y el punto decimal son trazos mínimos.
    if is_clock_font(font) and glyph.width <= 3 and glyph.height <= 8:
        return Match(glyph, ":", ":", 1.0, 0.0)

    fonts = compatible_fonts(font)
    aspect = glyph.width / glyph.height
    best: dict[str, float] = {}
    for template in templates:
        if template.font not in fonts:
            continue
        if template.font == font and (abs(template.height - glyph.height) > 2 or abs(template.width - glyph.width) > 2):
            continue
        if abs(template.width / template.height - aspect) > MAX_ASPECT_DIFF:
            continue
        score = _similarity(glyph.grid, template.grid)
        if template.font != font:
            score -= CROSS_FONT_PENALTY
        if score > best.get(template.label, -1.0):
            best[template.label] = score
    ranked = sorted(best.items(), key=lambda item: item[1], reverse=True)
    if not ranked:
        return Match(glyph, None, None, 0.0, 0.0)
    label, score = ranked[0]
    runner_up = ranked[1][1] if len(ranked) > 1 else 0.0
    serif = font.startswith("serif_")
    min_score, min_margin = (SERIF_MIN_SCORE, SERIF_MIN_MARGIN) if serif else (MIN_SCORE, MIN_MARGIN)
    if score < min_score or score - runner_up < min_margin:
        return Match(glyph, None, label, score, runner_up)
    return Match(glyph, label, label, score, runner_up)


@dataclass
class FieldReading:
    region: str
    text: str | None  # None si algún carácter no se reconoció
    matches: list[Match]

    @property
    def unknown(self) -> list[Match]:
        return [m for m in self.matches if m.label is None]


def read_region(frame: Frame, region: Region, templates: list[Template]) -> FieldReading:
    glyphs = extract_glyphs(frame.region_values(region))
    if is_clock_font(region.font):
        glyphs = clock_glyphs(glyphs)
    matches = [classify(glyph, region.font, templates) for glyph in glyphs]
    if not matches or any(m.label is None for m in matches):
        return FieldReading(region.name, None, matches)
    return FieldReading(region.name, "".join(m.label or "" for m in matches), matches)


def clock_glyphs(glyphs: list[Glyph]) -> list[Glyph]:
    """Solo los caracteres del reloj: termina en el primer espacio o paréntesis, o después de
    los dos dígitos de los segundos."""
    kept: list[Glyph] = []
    colons = 0
    after = 0
    for glyph in glyphs:
        if glyph.height > 13:  # paréntesis de "(Casual - 1.5)"
            break
        if kept and glyph.x0 - kept[-1].x1 > 9:
            break
        kept.append(glyph)
        if glyph.width <= 3 and glyph.height <= 8:
            colons += 1
        elif colons == 2:
            after += 1
            if after == 2:
                break
    return kept


CLOCK_RE = re.compile(r"^(\d{1,2}):(\d{2}):(\d{2})$")
POPULATION_RE = re.compile(r"^(\d{1,3})/(\d{1,3})$")


def parse_clock(text: str | None) -> int | None:
    if not text:
        return None
    found = CLOCK_RE.match(text)
    if not found:
        return None
    hours, minutes, seconds = (int(part) for part in found.groups())
    if minutes > 59 or seconds > 59:
        return None
    return hours * 3600 + minutes * 60 + seconds


def parse_int(text: str | None, maximum: int = 999_999) -> int | None:
    if not text or not text.isdigit():
        return None
    value = int(text)
    return value if value <= maximum else None


def parse_population(text: str | None) -> tuple[int, int] | None:
    if not text:
        return None
    found = POPULATION_RE.match(text)
    if not found:
        return None
    current, cap = int(found.group(1)), int(found.group(2))
    if cap > 500 or current > 500:
        return None
    return current, cap


@dataclass
class HudReading:
    clock_text: str | None
    clock_seconds: int | None
    resources: dict[str, int | None]
    population: tuple[int, int] | None
    villagers: int | None
    gatherers: dict[str, int | None]
    idle: int | None
    has_idle: bool | None
    fields: dict[str, FieldReading]

    @property
    def in_game(self) -> bool:
        """Se reconoce la barra de una partida: alcanza con dos campos grandes o el reloj."""
        big = sum(1 for name in (*RESOURCES, "population") if self.fields[name].text)
        return big >= 2 or self.clock_seconds is not None


def read_hud(frame: Frame, templates: list[Template], regions: tuple[Region, ...] = REGIONS) -> HudReading:
    frame.calibrate([region.box for region in regions])
    fields = {region.name: read_region(frame, region, templates) for region in regions}
    clock_text = fields["clock"].text
    idle_field = fields["idle"]
    idle = parse_int(idle_field.text, 999)
    if idle is not None:
        has_idle: bool | None = idle > 0
    elif idle_field.matches and not any(_looks_like_zero(m) for m in idle_field.matches):
        # Hay un número que no es 0 aunque no se sepa cuál: hay aldeanos ociosos.
        has_idle = True
    else:
        has_idle = None
    return HudReading(
        clock_text=clock_text,
        clock_seconds=parse_clock(clock_text),
        resources={name: parse_int(fields[name].text) for name in RESOURCES},
        population=parse_population(fields["population"].text),
        villagers=parse_int(fields["villagers"].text, 500),
        gatherers={name: parse_int(fields[f"{name}_villagers"].text, 500) for name in RESOURCES},
        idle=idle,
        has_idle=has_idle,
        fields=fields,
    )


ZERO_HINT = 0.85


def _looks_like_zero(match: Match) -> bool:
    return match.label == "0" or (match.best == "0" and match.score >= ZERO_HINT)


def templates_from_data(data: dict) -> list[Template]:
    templates = []
    for font, items in data.get("fonts", {}).items():
        for item in items:
            grid = tuple(float(v) for v in item["grid"])
            if len(grid) != GRID_W * GRID_H:
                continue
            templates.append(Template(str(item["label"]), font, int(item["w"]), int(item["h"]), grid))
    return templates


def template_to_data(template: Template) -> dict:
    return {"label": template.label, "w": template.width, "h": template.height, "grid": list(template.grid)}
