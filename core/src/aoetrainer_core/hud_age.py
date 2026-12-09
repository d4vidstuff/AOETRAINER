"""Edad de la partida según el escudo de la barra de arriba (el número romano en el círculo).

Se cuentan los trazos del número en vez de comparar el dibujo exacto: el dibujo cambia con el
brillo, el tinte o la escala de la captura, pero la cantidad de palos no.

- I (Alta Edad Media): un palo.
- II (Feudal) y III (Castillos): dos y tres palos rectos, a la misma distancia arriba y abajo.
- IV (Imperial): un palo y una V, cuyos dos trazos se juntan hacia abajo.
"""

from __future__ import annotations

from collections import Counter
from statistics import median

# Escudo en la franja de la barra (1920 × 1080, interfaz de fábrica).
AGE_EMBLEM_BOX = (584, 6, 622, 44)

NUMERAL_AGES = {"I": "dark", "II": "feudal", "III": "castle", "IV": "imperial"}

# El número es lo más claro del escudo. Lo que pasa este porcentaje del máximo es número;
# deja afuera el borde biselado de cada palo y el dibujo del fondo.
LEVEL = 0.82
# Menos brillo que esto es que no hay escudo (pantalla negra, menú, otra cosa encima).
MIN_PEAK = 110
# Alto mínimo del número (en píxeles de 1080 p mide unos 19).
MIN_HEIGHT = 12


def _runs(row: list[bool]) -> list[tuple[int, int]]:
    """Tramos seguidos de píxeles encendidos: (desde, hasta) inclusive."""
    runs = []
    start = None
    for x, on in enumerate(row):
        if on and start is None:
            start = x
        elif not on and start is not None:
            runs.append((start, x - 1))
            start = None
    if start is not None:
        runs.append((start, len(row) - 1))
    return runs


def _strokes(row: list[bool]) -> list[tuple[int, int]]:
    """Trazos de una fila. El borde biselado de un palo (fino, a un píxel) se une al palo."""
    merged: list[tuple[int, int]] = []
    for start, end in _runs(row):
        if merged and start - merged[-1][1] <= 2 and end - start <= 1:
            merged[-1] = (merged[-1][0], end)
        else:
            merged.append((start, end))
    return merged


def _mask(values: list[list[int]]) -> list[list[bool]] | None:
    peak = max((max(row) for row in values if row), default=0)
    if peak < MIN_PEAK:
        return None
    level = peak * LEVEL
    return [[v >= level for v in row] for row in values]


def _numeral_rows(mask: list[list[bool]]) -> tuple[int, int] | None:
    """Filas donde está el número: el tramo más largo de filas con algo encendido en el centro."""
    width = len(mask[0])
    # El número está centrado en el escudo; los costados tienen el borde del círculo.
    left, right = width // 5, width - width // 5
    lit = [any(row[left:right]) for row in mask]
    best: tuple[int, int] | None = None
    for start, end in _runs(lit):
        if best is None or end - start > best[1] - best[0]:
            best = (start, end)
    if best is None or best[1] - best[0] + 1 < MIN_HEIGHT:
        return None
    return best


def classify(values: list[list[int]]) -> dict:
    """Número romano del escudo a partir del brillo sin color (`Frame.whiteness`)."""
    empty = {"numeral": None, "age": None, "strokes": None}
    if not values or not values[0]:
        return empty
    mask = _mask(values)
    if mask is None:
        return empty
    rows = _numeral_rows(mask)
    if rows is None:
        return empty
    top, bottom = rows
    height = bottom - top + 1
    width = len(mask[0])
    left, right = width // 5, width - width // 5

    def band(lo: float, hi: float) -> list[list[tuple[int, int]]]:
        start, end = top + int(height * lo), top + int(height * hi)
        return [_strokes(mask[y][left:right]) for y in range(start, max(start + 1, end))]

    # Los remates de arriba y abajo unen los palos; el cuerpo del número está en el medio.
    high, low = _usual_count(band(0.15, 0.45)), _usual_count(band(0.55, 0.85))
    if high == low == 1:
        numeral = "I"
    elif high == low == 2:
        numeral = "II"
    elif high == 3 and low in (2, 3):
        # En el IV la V se cierra hacia abajo (y puede terminar en un solo trazo).
        numeral = "IV" if low == 2 or _closes_downward(band(0.15, 0.85)) else "III"
    else:
        numeral = None
    return {"numeral": numeral, "age": NUMERAL_AGES.get(numeral or ""), "strokes": high}


def _usual_count(rows: list[list[tuple[int, int]]]) -> int:
    """La cantidad de trazos más repetida en las filas (si empatan, la mayor)."""
    counts = Counter(len(r) for r in rows)
    return max(counts, key=lambda n: (counts[n], n)) if counts else 0


def _closes_downward(rows: list[list[tuple[int, int]]]) -> bool:
    """Los dos trazos de la derecha se acercan hacia abajo (la V del IV); en el III son paralelos."""
    gaps = [(r[2][0] + r[2][1]) / 2 - (r[1][0] + r[1][1]) / 2 for r in rows if len(r) == 3]
    if len(gaps) < 4:
        return False
    third = max(1, len(gaps) // 3)
    return median(gaps[:third]) - median(gaps[-third:]) >= 2
