"""Seguimiento del reloj de la partida y aprendizaje de los dígitos que faltan.

El reloj se lee con plantillas, pero al principio no hay plantillas de todos los dígitos
de la fuente del reloj. Con una lectura completa (por ejemplo 00:00:20) y la velocidad,
se sabe qué tiene que mostrar el reloj después. Cuando aparece un dígito desconocido en
una posición cuyo valor es seguro (el minuto, lejos del cambio de minuto), se guarda como
muestra de ese dígito. Con tres muestras parecidas en momentos distintos, se agrega como
plantilla y queda guardada para las próximas partidas.

Reglas para no aprender algo equivocado:
- La predicción tiene que venir de una lectura de menos de 90 segundos, sin pausas en el
  medio y con la velocidad conocida.
- Todos los dígitos reconocidos tienen que coincidir con la predicción.
- La posición del dígito desconocido tiene que dar el mismo valor en toda la ventana de
  incertidumbre de la predicción.
- La muestra no puede parecerse a una plantilla de otro dígito.
"""

from __future__ import annotations

from dataclasses import dataclass, field

from .hud import Glyph, Match, Template, _similarity

STANDARD_SPEEDS = (1.0, 1.5, 1.7, 2.0)
SPEED_SNAP = 0.05  # 5 %
MIN_SPEED_SPAN = 20.0  # segundos de juego entre lecturas para estimar la velocidad (error < 5 %)
PAUSE_AFTER = 2.5  # segundos reales sin cambios en el reloj, si no se conoce la velocidad
# Con la velocidad conocida, el reloj cambia cada 1/velocidad segundos reales: si pasan dos
# cambios sin que se mueva (más un margen por la captura cada medio segundo), está en pausa.
PAUSE_TICKS = 2.0
PAUSE_MARGIN = 0.4
ANCHOR_MAX_AGE = 90.0
LEARN_SAMPLES = 3
LEARN_CONSISTENCY = 0.95
LEARN_MAX_OTHER = 0.90
CLOCK_PATTERN = ("d", "d", ":", "d", "d", ":", "d", "d")


def snap_speed(raw: float) -> float | None:
    for speed in STANDARD_SPEEDS:
        if abs(raw - speed) <= speed * SPEED_SNAP:
            return speed
    return None


def clock_digits(seconds: int) -> str:
    hours, rest = divmod(seconds, 3600)
    minutes, secs = divmod(rest, 60)
    return f"{hours:02d}{minutes:02d}{secs:02d}"


@dataclass
class Anchor:
    game: float  # segundos de juego
    real: float  # segundos reales (monotónicos)


@dataclass
class LearningSample:
    label: str
    glyph: Glyph
    game_second: int


@dataclass
class ClockState:
    seconds: float | None
    text: str | None
    speed: float | None
    paused: bool
    source: str | None  # read | partial | predicted


@dataclass
class ClockTracker:
    speed_hint: float | None = None
    anchor: Anchor | None = None
    first_anchor: Anchor | None = None  # primera lectura del tramo sin pausas
    speed: float | None = None
    last_signature: bytes | None = None
    last_change: float | None = None
    paused: bool = False
    pending: dict[str, list[LearningSample]] = field(default_factory=dict)
    learned: list[Template] = field(default_factory=list)
    # Fuente de los dígitos que aprende (la del reloj de la barra que se está leyendo).
    font: str = "clock"

    # --- velocidad y predicción ---

    def current_speed(self) -> float | None:
        return self.speed or self.speed_hint

    def predict(self, now: float) -> float | None:
        if self.anchor is None:
            return None
        speed = self.current_speed()
        if speed is None:
            return None
        end = now
        if self.paused and self.last_change is not None:
            end = max(self.anchor.real, self.last_change)
        return self.anchor.game + (end - self.anchor.real) * speed

    def uncertainty(self, now: float) -> float:
        if self.anchor is None:
            return float("inf")
        # Error de muestreo (medio cuadro, el reloj se actualiza cada segundo de juego)
        # más el error de velocidad si todavía no se estimó.
        base = 1.0
        if self.speed is None:
            base += (now - self.anchor.real) * 0.05
        return base

    def _set_anchor(self, game: float, now: float) -> None:
        predicted = self.predict(now)
        if self.anchor is not None and predicted is not None and game < predicted - 5:
            # El reloj volvió atrás: partida nueva o replay.
            self.first_anchor = None
            self.speed = None
        self.anchor = Anchor(game, now)
        if self.first_anchor is None or self.paused:
            self.first_anchor = Anchor(game, now)
        elif game - self.first_anchor.game >= MIN_SPEED_SPAN and now > self.first_anchor.real:
            raw = (game - self.first_anchor.game) / (now - self.first_anchor.real)
            snapped = snap_speed(raw)
            if snapped is not None:
                self.speed = snapped

    # --- pausa ---

    def observe_signature(self, signature: bytes, now: float) -> None:
        if signature != self.last_signature:
            if self.paused and self.anchor is not None and self.last_change is not None:
                # Se corre el ancla lo que duró la pausa, para no contar ese tiempo.
                self.anchor = Anchor(self.anchor.game, self.anchor.real + (now - self.last_change))
                self.first_anchor = None
            self.last_signature = signature
            self.last_change = now
            self.paused = False
        elif self.last_change is not None and now - self.last_change >= self.pause_after():
            self.paused = True

    def pause_after(self) -> float:
        speed = self.current_speed()
        if not speed:
            return PAUSE_AFTER
        return min(PAUSE_AFTER, PAUSE_TICKS / speed + PAUSE_MARGIN)

    # --- lecturas ---

    def update(self, matches: list[Match], now: float, known: list[Template]) -> ClockState:
        """Procesa una lectura del reloj. `now` es el tiempo real en segundos (monotónico)."""
        labels = [m.label for m in matches]
        full = _seconds_from_labels(labels)
        if full is not None:
            # El reloj muestra el segundo entero: el tiempo real está entre full y full + 1.
            self._set_anchor(full + 0.5, now)
            return ClockState(full + 0.5, "".join(labels), self.current_speed(), self.paused, "read")  # type: ignore[arg-type]

        self._learn(matches, labels, now, known)
        partial = self._resolve_partial(labels, now)
        if partial is not None:
            self._set_anchor(partial + 0.5, now)
            return ClockState(partial + 0.5, None, self.current_speed(), self.paused, "partial")

        if self.anchor is not None and now - self.anchor.real > ANCHOR_MAX_AGE * 3:
            self.anchor = None
        predicted = self.predict(now)
        return ClockState(predicted, None, self.current_speed(), self.paused, "predicted" if predicted is not None else None)

    def _candidates(self, labels: list[str | None], now: float) -> list[int]:
        """Segundos de juego compatibles con los dígitos leídos y con la predicción."""
        if [("d" if (lab is None or lab.isdigit()) else lab) for lab in labels] != list(CLOCK_PATTERN):
            return []
        predicted = self.predict(now)
        if predicted is None or self.anchor is None or now - self.anchor.real > ANCHOR_MAX_AGE:
            return []
        margin = self.uncertainty(now)
        digits = [lab for lab in labels if lab != ":"]
        found = []
        for second in range(max(0, int(predicted - margin) - 1), int(predicted + margin) + 2):
            if abs(second + 0.5 - predicted) > margin + 0.5:
                continue
            expected = clock_digits(second)
            if all(d is None or d == e for d, e in zip(digits, expected)):
                found.append(second)
        return found

    def _resolve_partial(self, labels: list[str | None], now: float) -> int | None:
        # Con la velocidad elegida en el overlay no alcanza: tiene que estar medida.
        if self.speed is None:
            return None
        candidates = self._candidates(labels, now)
        return candidates[0] if len(candidates) == 1 else None

    def _learn(self, matches: list[Match], labels: list[str | None], now: float, known: list[Template]) -> None:
        # Solo con la velocidad medida en esta partida: la elegida en el overlay puede estar mal.
        if self.paused or self.speed is None:
            return
        candidates = self._candidates(labels, now)
        if not candidates:
            return
        digit_matches = [m for m in matches if m.label != ":"]
        for position, match in enumerate(digit_matches):
            if match.label is not None:
                continue
            values = {clock_digits(c)[position] for c in candidates}
            if len(values) != 1:
                continue
            label = values.pop()
            # Si se parece a otro dígito conocido, no se aprende (podría ser un error de lectura).
            if any(t.label != label and _similarity(t.grid, match.glyph.grid) >= LEARN_MAX_OTHER for t in known):
                continue
            samples = self.pending.setdefault(label, [])
            if samples and _similarity(samples[0].glyph.grid, match.glyph.grid) < LEARN_CONSISTENCY:
                # Muestras que no coinciden entre sí: se descarta todo y se vuelve a empezar.
                self.pending[label] = []
                continue
            samples.append(LearningSample(label, match.glyph, candidates[0]))
            distinct_seconds = {s.game_second for s in samples}
            if len(samples) >= LEARN_SAMPLES and len(distinct_seconds) >= 2:
                for sample in samples[:LEARN_SAMPLES]:
                    self.learned.append(
                        Template(label, self.font, sample.glyph.width, sample.glyph.height, sample.glyph.grid)
                    )
                self.pending[label] = []


def _seconds_from_labels(labels: list[str | None]) -> int | None:
    if not labels or None in labels:
        return None
    text = "".join(labels)  # type: ignore[arg-type]
    from .hud import parse_clock

    return parse_clock(text)
