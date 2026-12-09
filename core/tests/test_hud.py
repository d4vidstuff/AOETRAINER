"""Lectura de la barra del juego con recortes reales (1920 x 1080) y partidas simuladas."""

from __future__ import annotations

import io
import json
import math
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFont

from aoetrainer_core import hud
from aoetrainer_core.api import create_app
from aoetrainer_core.hud import PROFILES, REGION_BY_NAME, Frame, classify, clock_glyphs, extract_glyphs, read_hud, templates_from_data
from aoetrainer_core.hud_clock import ClockTracker, clock_digits, snap_speed
from aoetrainer_core.hud_glyphs import GLYPHS
from aoetrainer_core.hud_reader import HudService, png_bytes

FIXTURES = Path(__file__).parent / "fixtures" / "hud"
LABELS: dict[str, dict[str, str]] = json.loads((FIXTURES / "labels.json").read_text(encoding="utf-8"))
TEMPLATES = templates_from_data(GLYPHS)


def load(name: str) -> Frame:
    image = Image.open(FIXTURES / name).convert("RGB")
    return Frame(image.width, image.height, image.tobytes(), "RGB")


def profile_of(name: str) -> str:
    return LABELS[name].get("_profile", "default")


def fields_of(name: str) -> dict[str, str]:
    return {k: v for k, v in LABELS[name].items() if not k.startswith("_")}


def samples():
    # Solo las capturas de la barra normal (la serif se prueba aparte).
    for name in LABELS:
        if profile_of(name) != "default":
            continue
        frame = load(name)
        for region_name, text in fields_of(name).items():
            region = REGION_BY_NAME[region_name]
            glyphs = extract_glyphs(frame.whiteness(region.box))
            if region.font == "clock":
                glyphs = clock_glyphs(glyphs)
            assert len(glyphs) == len(text)
            for glyph, label in zip(glyphs, text):
                if label != ":":
                    yield region.font, label, glyph


# --- Lectura de capturas reales ---


@pytest.mark.parametrize("name", sorted(LABELS))
def test_reads_every_field_of_the_real_captures(name):
    reading = read_hud(load(name), TEMPLATES, PROFILES[profile_of(name)])
    labels = fields_of(name)
    for region_name, expected in labels.items():
        assert reading.fields[region_name].text == expected, region_name
    assert reading.in_game
    current, cap = labels["population"].split("/")
    assert reading.population == (int(current), int(cap))
    assert reading.resources["wood"] == int(labels["wood"])
    assert reading.villagers == int(labels["villagers"])
    assert reading.idle == int(labels["idle"])
    assert reading.has_idle is (int(labels["idle"]) > 0)


def test_clock_of_the_captures():
    assert read_hud(load("hud-1.png"), TEMPLATES).clock_seconds == 123
    assert read_hud(load("hud-2.png"), TEMPLATES).clock_seconds == 142
    assert read_hud(load("hud-3.png"), TEMPLATES).clock_seconds == 153
    # Captura del usuario a velocidad normal (1.7).
    assert read_hud(load("hud-4.png"), TEMPLATES).clock_seconds == 173


@pytest.mark.parametrize("missing", sorted({label for _, label, _ in samples()}))
def test_unknown_digits_are_left_unread_instead_of_guessed(missing):
    reduced = [t for t in TEMPLATES if t.label != missing]
    for font, label, glyph in samples():
        if label == missing:
            assert classify(glyph, font, reduced).label is None, (font, label)


def test_parsers_reject_impossible_values():
    assert hud.parse_clock("00:61:00") is None
    assert hud.parse_clock("1:02:03") == 3723
    assert hud.parse_population("4/5") == (4, 5)
    assert hud.parse_population("45") is None
    assert hud.parse_int("12a") is None


# --- Imágenes sintéticas a partir de las capturas ---


class Canvas:
    """Copia editable de una captura para dibujar números que no aparecen en las reales."""

    def __init__(self, base: str = "hud-1.png") -> None:
        self.image = Image.open(FIXTURES / base).convert("RGB")

    def clear(self, box: tuple[int, int, int, int], color=(25, 25, 25)) -> None:
        ImageDraw.Draw(self.image).rectangle((box[0], box[1], box[2] - 1, box[3] - 1), fill=color)

    def paste(self, pixels: list[list[int]], x: int, y: int) -> int:
        for dy, row in enumerate(pixels):
            for dx, value in enumerate(row):
                if value:
                    self.image.putpixel((x + dx, y + dy), (value, value, value))
        return x + len(pixels[0])

    def frame(self) -> Frame:
        return Frame(self.image.width, self.image.height, self.image.tobytes(), "RGB")


def glyph_pixels(name: str, region: str, index: int) -> list[list[int]]:
    frame = load(name)
    glyphs = extract_glyphs(frame.whiteness(REGION_BY_NAME[region].box))
    return glyphs[index].pixels


def test_idle_villagers_other_than_zero_are_detected():
    canvas = Canvas()
    idle = REGION_BY_NAME["idle"]
    # Se borra el 0 (los píxeles blancos) y se dibuja el 3 chico de la comida en su lugar.
    canvas.clear((545, 31, 553, 41), color=(0, 0, 0))
    canvas.paste(glyph_pixels("hud-1.png", "food_villagers", 0), 546, 32)
    reading = read_hud(canvas.frame(), TEMPLATES)
    assert idle.name in reading.fields
    assert reading.idle == 3
    assert reading.has_idle is True


def test_unknown_idle_number_still_counts_as_idle_villagers():
    canvas = Canvas()
    canvas.clear((545, 31, 553, 41), color=(0, 0, 0))
    canvas.paste(synthetic_digits()["7"], 546, 31)
    reading = read_hud(canvas.frame(), TEMPLATES)
    assert reading.idle is None
    assert reading.has_idle is True


# Dígitos de otra tipografía para simular los del reloj que no aparecen en las capturas.
_SYNTHETIC: dict[str, list[list[int]]] = {}


def synthetic_digits() -> dict[str, list[list[int]]]:
    if _SYNTHETIC:
        return _SYNTHETIC
    font = ImageFont.load_default(size=15)
    for digit in "0123456789":
        image = Image.new("L", (20, 24), 0)
        ImageDraw.Draw(image).text((3, 2), digit, fill=255, font=font)
        left, top, right, bottom = image.getbbox()
        crop = image.crop((left, top, right, bottom))
        _SYNTHETIC[digit] = [[255 if crop.getpixel((x, y)) >= 140 else 0 for x in range(crop.width)] for y in range(crop.height)]
    return _SYNTHETIC


def clock_bitmaps() -> dict[str, list[list[int]]]:
    """0, 2, 3 y ":" de las capturas; el resto, sintéticos (desconocidos para el lector)."""
    bitmaps = dict(synthetic_digits())
    hud1 = extract_glyphs(load("hud-1.png").whiteness(REGION_BY_NAME["clock"].box))
    hud2 = extract_glyphs(load("hud-2.png").whiteness(REGION_BY_NAME["clock"].box))
    bitmaps["0"] = hud1[0].pixels
    bitmaps[":"] = hud1[2].pixels
    bitmaps["2"] = hud2[6].pixels
    bitmaps["3"] = hud1[7].pixels
    return bitmaps


def clock_frame(seconds: int, bitmaps: dict[str, list[list[int]]]) -> Frame:
    canvas = Canvas()
    canvas.clear((845, 6, 1000, 26))
    digits = clock_digits(seconds)
    text = f"{digits[0:2]}:{digits[2:4]}:{digits[4:6]}"
    x = 851
    for char in text:
        pixels = bitmaps[char]
        top = 14 if char == ":" else 10
        x = canvas.paste(pixels, x, top) + 3
    return canvas.frame()


def test_synthetic_digits_are_unknown_to_the_reader():
    # Condición de la simulación: los dígitos sintéticos no se confunden con los reales.
    bitmaps = clock_bitmaps()
    frame = clock_frame(1 * 3600 + 45 * 60 + 18, bitmaps)  # 01:45:18
    reading = read_hud(frame, TEMPLATES)
    labels = [m.label for m in reading.fields["clock"].matches]
    # 01:45:18 → solo el 0 viene de las capturas; 1, 4, 5 y 8 son sintéticos y no se leen.
    assert labels == ["0", None, ":", None, None, ":", None, None]
    assert reading.clock_seconds is None


def simulate(service: HudService, start: int, end: int, speed: float, bitmaps, pause=None, step=0.5):
    """Juega desde `start` hasta `end` (segundos de juego). Devuelve los errores del reloj."""
    real = 1000.0
    game = float(start)
    errors = []
    paused_until = None
    while game < end:
        if pause and pause[0] <= game and paused_until is None:
            paused_until = real + pause[1]
        frozen = paused_until is not None and real < paused_until
        state = service.process(clock_frame(int(game), bitmaps), (1920, 1080), real)
        clock = state["clock"]
        if clock["seconds"] is not None:
            errors.append((game, clock["seconds"], clock["source"], clock["paused"], frozen))
        real += step
        if not frozen:
            game += step * speed
    simulate.last = (real, game)
    return errors


def new_service(tmp_path, base_templates=None) -> HudService:
    service = HudService(capture_factory=lambda: None, directory=tmp_path)  # type: ignore[arg-type]
    if base_templates is not None:
        service._base = base_templates
    service._learned = []
    return service


def test_learns_the_missing_clock_digits_during_a_game(tmp_path):
    bitmaps = clock_bitmaps()
    service = new_service(tmp_path)
    errors = simulate(service, start=0, end=11 * 60, speed=1.5, bitmaps=bitmaps)

    learned = {t.label for t in service._learned}
    assert learned >= set("1456789"), learned
    # Cada plantilla aprendida corresponde al dígito correcto.
    for template in service._learned:
        own = extract_glyphs(
            [[0] * 14] + [[0] + [v for v in row] + [0] * (13 - len(row)) for row in bitmaps[template.label]] + [[0] * 14]
        )[0]
        assert hud._similarity(own.grid, template.grid) > 0.99, template.label
    # El reloj nunca se aleja más de un segundo y medio del real.
    worst = max(abs(game - seconds) for game, seconds, *_ in errors)
    assert worst <= 1.6, worst
    # Al final lee el reloj completo (11:47 tiene un 7) y la velocidad medida es Casual.
    real, game = simulate.last
    real += (11 * 60 + 47 - game) / 1.5
    state = service.process(clock_frame(11 * 60 + 47, bitmaps), (1920, 1080), real)
    assert state["clock"]["source"] == "read"
    assert math.isclose(state["clock"]["seconds"], 11 * 60 + 47.5)
    assert state["clock"]["speed"] == 1.5
    assert set(state["learned_digits"]) >= set("1456789")
    # Lo aprendido queda guardado para la próxima vez.
    again = HudService(capture_factory=lambda: None, directory=tmp_path)  # type: ignore[arg-type]
    assert {t.label for t in again._learned} == learned


def test_wrong_speed_in_the_overlay_does_not_teach_wrong_digits(tmp_path):
    bitmaps = clock_bitmaps()
    service = new_service(tmp_path)
    service._tracker.speed_hint = 1.7  # el juego va a 1.5
    simulate(service, start=0, end=10 * 60, speed=1.5, bitmaps=bitmaps)
    for template in service._learned:
        expected = extract_glyphs(
            [[0] * 14] + [[0] + list(row) + [0] * (13 - len(row)) for row in bitmaps[template.label]] + [[0] * 14]
        )[0]
        assert hud._similarity(expected.grid, template.grid) > 0.99, template.label
    assert service._tracker.speed == 1.5


def test_pause_freezes_the_clock(tmp_path):
    bitmaps = clock_bitmaps()
    service = new_service(tmp_path)
    errors = simulate(service, start=0, end=4 * 60, speed=1.7, bitmaps=bitmaps, pause=(130, 20))
    paused = [e for e in errors if e[3]]
    assert paused, "no detectó la pausa"
    assert all(abs(game - seconds) <= 1.6 for game, seconds, *_ in errors)


def test_pause_is_detected_quickly_and_never_while_running(tmp_path):
    bitmaps = clock_bitmaps()
    for speed in (1.0, 1.5, 1.7, 2.0):
        service = new_service(tmp_path / str(speed))
        errors = simulate(service, start=0, end=3 * 60, speed=speed, bitmaps=bitmaps, pause=(100, 15))
        # Nunca marca pausa con el juego corriendo, salvo el segundo de juego que tarda el
        # reloj en moverse al reanudar.
        wrong = [e for e in errors if e[3] and not e[4]]
        assert all(100 <= e[0] < 101 for e in wrong), (speed, wrong)
        # Detecta la pausa en menos de 2,5 segundos reales (5 capturas).
        frozen = [e for e in errors if e[4]]
        first_paused = next(i for i, e in enumerate(frozen) if e[3])
        assert first_paused <= 5, (speed, first_paused)


def test_new_game_restarts_the_clock(tmp_path):
    bitmaps = clock_bitmaps()
    service = new_service(tmp_path)
    simulate(service, start=0, end=90, speed=1.5, bitmaps=bitmaps)
    state = service.process(clock_frame(0, bitmaps), (1920, 1080), 50_000.0)
    assert state["clock"]["seconds"] == 0.5


def test_snap_speed():
    assert snap_speed(1.52) == 1.5
    assert snap_speed(1.68) == 1.7
    assert snap_speed(1.6) is None


def test_clock_tracker_without_reading_has_no_time():
    tracker = ClockTracker()
    state = tracker.update([], 10.0, TEMPLATES)
    assert state.seconds is None and state.source is None


# --- Estados del servicio ---


def test_black_capture_asks_for_borderless_window(tmp_path):
    service = new_service(tmp_path)
    black = Frame(hud.STRIP_WIDTH, hud.STRIP_HEIGHT, bytes(hud.STRIP_WIDTH * hud.STRIP_HEIGHT * 4))
    state = service.process(black, (1920, 1080), 1.0)
    assert state["status"] == "no_image"
    assert "Pantalla completa en ventana" in state["message"]


def test_other_window_sizes_are_read_if_the_bar_is_there(tmp_path):
    # Ventana maximizada (sin la barra de título): la barra del juego queda igual.
    assert new_service(tmp_path).process(load("hud-1.png"), (1920, 1017), 1.0)["status"] == "reading"
    canvas = Canvas()
    canvas.clear((0, 0, hud.STRIP_WIDTH, hud.STRIP_HEIGHT), color=(90, 70, 50))
    state = new_service(tmp_path).process(canvas.frame(), (2560, 1440), 1.0)
    assert state["status"] == "unsupported_resolution"
    assert "2560 × 1440" in state["message"]


def test_game_window_is_recognized():
    from aoetrainer_core.capture_win import ClientArea, is_game_window, strip_size

    assert is_game_window("Age of Empires II: Definitive Edition", None)
    assert is_game_window("Cualquier título", r"C:\Games\AoE2DE\AoE2DE_s.exe")
    assert not is_game_window("AoE2 Trainer by nachito", r"C:\x\AoE2DE_s.exe")
    assert not is_game_window("Age of Empires II - Wikipedia - Chrome", None)
    assert strip_size(ClientArea(0, 0, 1920, 1017)) == (hud.STRIP_WIDTH, hud.STRIP_HEIGHT)
    assert strip_size(ClientArea(0, 0, 800, 30)) == (800, 30)


def test_screen_without_a_game(tmp_path):
    canvas = Canvas()
    canvas.clear((0, 0, hud.STRIP_WIDTH, hud.STRIP_HEIGHT), color=(90, 70, 50))
    state = new_service(tmp_path).process(canvas.frame(), (1920, 1080), 1.0)
    assert state["status"] == "no_game"


def test_reading_state_and_unknown_samples(tmp_path):
    service = new_service(tmp_path)
    state = service.process(load("hud-1.png"), (1920, 1080), 1.0)
    assert state["status"] == "reading"
    assert state["resources"] == {"wood": 200, "food": 260, "gold": 100, "stone": 200}
    assert state["population"] == {"current": 4, "cap": 5}
    assert state["clock"]["source"] == "read"
    assert state["known_digits"]["clock"] == "012345679"

    # Un 7 en la madera no se conoce: queda sin leer y se guarda como muestra.
    canvas = Canvas()
    canvas.clear((70, 24, 79, 35))
    canvas.paste(synthetic_digits()["7"], 71, 24)
    state = service.process(canvas.frame(), (1920, 1080), 2.0)
    assert state["resources"]["wood"] is None
    lines = (tmp_path / "muestras.jsonl").read_text(encoding="utf-8").splitlines()
    assert any(json.loads(line)["region"] == "wood" for line in lines)


def test_png_of_the_strip_is_valid():
    frame = load("hud-2.png")
    image = Image.open(io.BytesIO(png_bytes(frame)))
    assert image.size == (hud.STRIP_WIDTH, hud.STRIP_HEIGHT)
    assert image.convert("RGB").tobytes() == frame.data


# --- API ---


class FakeCapture:
    size = (1920, 1080)

    def __init__(self) -> None:
        self.frame = load("hud-1.png")

    def grab(self) -> Frame:
        return self.frame

    def close(self) -> None:
        pass


def test_hud_endpoint_starts_the_capture_and_reads(tmp_path):
    import time

    service = HudService(capture_factory=FakeCapture, directory=tmp_path, interval=0.05)
    client = TestClient(create_app(hud_service=service))
    first = client.get("/hud", params={"speed": 1.5}).json()
    assert first["status"] in ("starting", "reading")
    deadline = time.monotonic() + 5
    state = first
    while state["status"] != "reading" and time.monotonic() < deadline:
        time.sleep(0.05)
        state = client.get("/hud").json()
    assert state["status"] == "reading"
    assert state["population"] == {"current": 4, "cap": 5}
    assert state["frame_age"] is not None and state["frame_age"] < 2

    saved = client.post("/hud/sample").json()
    assert Path(saved["path"]).is_file()


def test_hud_endpoint_validates_speed(tmp_path):
    service = HudService(capture_factory=FakeCapture, directory=tmp_path)
    client = TestClient(create_app(hud_service=service))
    assert client.get("/hud", params={"speed": 9}).status_code == 422


def test_capture_errors_are_reported(tmp_path):
    def broken():
        raise OSError("sin pantalla")

    import time

    service = HudService(capture_factory=broken, directory=tmp_path, interval=0.05)
    service.snapshot()
    deadline = time.monotonic() + 3
    state = service.snapshot()
    while state["status"] != "unavailable" and time.monotonic() < deadline:
        time.sleep(0.05)
        state = service.snapshot()
    assert state["status"] == "unavailable"
    assert "sin pantalla" in state["message"]


# --- Enseñar dígitos desde la app ---


def wood_207() -> Frame:
    canvas = Canvas()
    canvas.clear((70, 24, 79, 35))
    canvas.paste(synthetic_digits()["7"], 71, 24)
    return canvas.frame()


def test_teaching_an_unknown_digit_makes_it_readable(tmp_path):
    service = new_service(tmp_path)
    assert service.process(wood_207(), (1920, 1080), 1.0)["resources"]["wood"] is None

    unknown = service.unknown_groups()
    group = next(g for g in unknown["groups"] if "wood" in g["regions"])
    assert group["font"] == "big"
    assert len(group["pixels"]) == group["height"]

    after = service.teach(group["id"], "7")
    assert "7" in after["known_digits"]["big"]
    assert all(g["id"] != group["id"] for g in after["groups"])
    assert service.process(wood_207(), (1920, 1080), 2.0)["resources"]["wood"] == 207

    # Queda guardado y se puede olvidar.
    again = HudService(capture_factory=lambda: None, directory=tmp_path)  # type: ignore[arg-type]
    assert "7" in again.unknown_groups()["known_digits"]["big"]
    again.forget_learned()
    assert again.process(wood_207(), (1920, 1080), 3.0)["resources"]["wood"] is None


def test_discarding_a_group_and_invalid_labels(tmp_path):
    service = new_service(tmp_path)
    service.process(wood_207(), (1920, 1080), 1.0)
    group = service.unknown_groups()["groups"][0]
    with pytest.raises(ValueError):
        service.teach(group["id"], "a")
    with pytest.raises(KeyError):
        service.teach("no-existe", "7")
    after = service.teach(group["id"], "")
    assert all(g["id"] != group["id"] for g in after["groups"])
    assert service.process(wood_207(), (1920, 1080), 2.0)["resources"]["wood"] is None


def test_teach_endpoints(tmp_path):
    service = HudService(capture_factory=FakeCapture, directory=tmp_path)
    service.process(wood_207(), (1920, 1080), 1.0)
    client = TestClient(create_app(hud_service=service))
    before = client.get("/hud/unknown").json()
    groups = before["groups"]
    target = next(g for g in groups if "wood" in g["regions"])
    assert client.post(f"/hud/unknown/{target['id']}", json={"label": "77"}).status_code == 422
    assert client.post(f"/hud/unknown/{target['id']}", json={"label": "x"}).status_code == 422
    assert client.post("/hud/unknown/nada", json={"label": "7"}).status_code == 404
    taught = client.post(f"/hud/unknown/{target['id']}", json={"label": "7"}).json()
    assert "7" in taught["known_digits"]["big"]
    assert taught["learned_digits"]
    forgotten = client.delete("/hud/learned").json()
    assert forgotten["known_digits"] == before["known_digits"] and not forgotten["learned_digits"]


def test_signatures_follow_the_drawing_even_without_reading_it():
    from aoetrainer_core.hud_reader import field_signature

    def signature(name: str, field: str) -> str | None:
        return field_signature(read_hud(load(name), TEMPLATES).fields[field])

    # Misma cantidad en dos capturas distintas: misma huella. Otra cantidad: otra huella.
    assert signature("hud-1.png", "villagers") == signature("hud-2.png", "villagers")
    assert signature("hud-1.png", "villagers") != signature("hud-4.png", "villagers")
    assert signature("hud-1.png", "population") != signature("hud-4.png", "population")
    # Sin plantillas no se reconoce ningún número, pero la huella es la misma.
    blind = field_signature(read_hud(load("hud-4.png"), []).fields["villagers"])
    assert blind == signature("hud-4.png", "villagers")


def _emblem_variant(name: str, brightness: float) -> Frame:
    from PIL import Image, ImageEnhance

    image = ImageEnhance.Brightness(Image.open(FIXTURES / name).convert("RGB")).enhance(brightness)
    return Frame(image.width, image.height, image.tobytes(), "RGB")


def _synthetic_numeral(numeral: str, spacing: int = 7, brightness: float = 1.0) -> Frame:
    """El escudo de hud-1.png con el palo de la I repetido (II, III) o con una V dibujada (IV).

    Todavía no hay capturas reales de Feudal en adelante: esto prueba la lógica de contar trazos.
    """
    from PIL import Image, ImageDraw, ImageEnhance

    image = Image.open(FIXTURES / "hud-1.png").convert("RGB")
    stroke = image.crop((595, 16, 606, 36))
    shape = stroke.convert("L").point(lambda v: 255 if v >= 170 else 0)
    image.paste(image.crop((586, 16, 597, 36)), (595, 16))  # borra la I
    offsets = {"I": [0], "II": [-(spacing // 2), spacing - spacing // 2], "III": [-spacing, 0, spacing], "IV": [-6]}
    for dx in offsets[numeral]:
        image.paste(stroke, (595 + dx, 16), shape)
    if numeral == "IV":
        draw = ImageDraw.Draw(image)
        draw.line([(598, 18), (603, 34)], fill=(235, 235, 235), width=2)
        draw.line([(609, 18), (604, 34)], fill=(235, 235, 235), width=2)
    image = ImageEnhance.Brightness(image).enhance(brightness)
    return Frame(image.width, image.height, image.tobytes(), "RGB")


@pytest.mark.parametrize("brightness", [0.45, 0.6, 0.8, 1.0, 1.3, 1.6])
def test_age_emblem_reads_the_dark_age_with_any_brightness(brightness):
    from aoetrainer_core.hud_reader import age_emblem

    # Antes una captura un poco más oscura daba otra "huella" y se tomaba como la edad siguiente.
    for name in ("hud-1.png", "hud-3.png", "hud-4.png", "hud-5.png"):
        assert age_emblem(_emblem_variant(name, brightness)) == {"numeral": "I", "age": "dark", "strokes": 1}


@pytest.mark.parametrize("numeral,age", [("I", "dark"), ("II", "feudal"), ("III", "castle"), ("IV", "imperial")])
@pytest.mark.parametrize("spacing", [6, 7, 9])
@pytest.mark.parametrize("brightness", [0.5, 1.0, 1.4])
def test_age_emblem_counts_the_strokes_of_the_numeral(numeral, age, spacing, brightness):
    from aoetrainer_core.hud_reader import age_emblem

    read = age_emblem(_synthetic_numeral(numeral, spacing, brightness))
    assert (read["numeral"], read["age"]) == (numeral, age)


def test_age_emblem_unknown_without_an_emblem():
    from aoetrainer_core.hud_reader import age_emblem

    nothing = {"numeral": None, "age": None, "strokes": None}
    assert age_emblem(Frame(1110, 50, bytes(1110 * 50 * 3), "RGB")) == nothing
    assert age_emblem(Frame(10, 10, bytes(10 * 10 * 3), "RGB")) == nothing
    # Ruido sin un número en el medio.
    import random

    rng = random.Random(1)
    noise = bytes(rng.randrange(0, 120) for _ in range(1110 * 50 * 3))
    assert age_emblem(Frame(1110, 50, noise, "RGB"))["numeral"] is None


def test_emblem_samples_are_saved_once_per_numeral(tmp_path):
    from aoetrainer_core.hud_reader import HudService

    service = HudService(directory=tmp_path)
    dark = load("hud-1.png")
    for second in range(3):
        service._save_emblem(dark, {"numeral": "I"}, float(second))
    service._save_emblem(dark, {"numeral": None}, 10.0)
    service._save_emblem(dark, {"numeral": None}, 20.0)  # muy seguido: no
    service._save_emblem(dark, {"numeral": None}, 80.0)
    names = sorted(p.name.split("-")[1] for p in tmp_path.glob("escudo-*.png"))
    assert names == ["I", "desconocido", "desconocido"]


def test_game_window_capture_falls_back_to_printwindow_when_black(monkeypatch):
    import sys
    import types

    from aoetrainer_core import capture_win
    from aoetrainer_core.capture_win import ClientArea, GameWindowCapture

    bright = load("hud-1.png")
    calls = {"grab": [], "print": 0}

    class FakeShot:
        def __init__(self, frame):
            self.width, self.height, self.bgra = frame.width, frame.height, frame.data

    class FakeMss:
        monitors = [{}, {"left": 0, "top": 0, "width": 1920, "height": 1080}]

        def grab(self, region):
            calls["grab"].append(region)
            return FakeShot(Frame(region["width"], region["height"], bytes(region["width"] * region["height"] * 4), "BGRA"))

        def close(self):
            pass

    def fake_print(hwnd, area):
        calls["print"] += 1
        return bright

    monkeypatch.setitem(sys.modules, "mss", types.SimpleNamespace(mss=FakeMss))
    monkeypatch.setattr(capture_win, "_dpi_aware", lambda: None, raising=False)
    monkeypatch.setattr(capture_win, "find_game_window", lambda: 42, raising=False)
    monkeypatch.setattr(
        capture_win, "window_details", lambda hwnd: {"title": "Age of Empires II: Definitive Edition", "process": "AoE2DE_s.exe"}, raising=False
    )
    monkeypatch.setattr(capture_win, "client_area", lambda hwnd: ClientArea(100, 31, 1920, 1017), raising=False)
    monkeypatch.setattr(capture_win, "print_window", fake_print, raising=False)
    monkeypatch.setattr(
        capture_win, "user32", types.SimpleNamespace(IsWindow=lambda h: True, IsIconic=lambda h: False), raising=False
    )

    capture = GameWindowCapture()
    assert capture.source == "window" and capture.size == (1920, 1017)
    # La copia de pantalla sale negra: pasa a PrintWindow y se queda ahí.
    assert capture.grab() is bright
    assert calls["grab"][0] == {"left": 100, "top": 31, "width": hud.STRIP_WIDTH, "height": hud.STRIP_HEIGHT}
    assert capture.grab() is bright
    assert len(calls["grab"]) == 1 and calls["print"] == 2
    assert capture.info["method"].startswith("imagen de la ventana") and capture.info["screen_brightness"] == 0
    assert capture.info["process"] == "AoE2DE_s.exe" and capture.info["area"]["height"] == 1017

    # Sin ventana del juego: el monitor principal, como antes.
    monkeypatch.setattr(capture_win, "find_game_window", lambda: None, raising=False)
    fallback = GameWindowCapture()
    assert fallback.source == "monitor" and fallback.size == (1920, 1080)


def test_missing_game_window_is_explained(tmp_path, monkeypatch):
    import sys

    monkeypatch.setattr(sys, "platform", "win32")
    canvas = Canvas()
    canvas.clear((0, 0, hud.STRIP_WIDTH, hud.STRIP_HEIGHT), color=(90, 70, 50))
    state = new_service(tmp_path).process(canvas.frame(), (1024, 768), 1.0, "monitor")
    assert state["status"] == "no_game" and "ventana de Age of Empires II" in state["message"]


def test_each_problem_is_named(tmp_path, monkeypatch):
    import sys

    service = new_service(tmp_path)
    black = Frame(hud.STRIP_WIDTH, hud.STRIP_HEIGHT, bytes(hud.STRIP_WIDTH * hud.STRIP_HEIGHT * 4))
    canvas = Canvas()
    canvas.clear((0, 0, hud.STRIP_WIDTH, hud.STRIP_HEIGHT), color=(90, 70, 50))
    menu = canvas.frame()
    window = {"source": "window", "title": "Age of Empires II: Definitive Edition", "screen_brightness": 0, "window_brightness": 0}

    black_state = service.process(black, (1920, 1080), 1.0, window)
    assert black_state["problem"] == "black" and "pidiéndole la imagen a la ventana" in black_state["message"]
    assert black_state["diagnostics"]["capture"]["title"].startswith("Age of Empires")
    assert service.process(menu, (1920, 1080), 1.0, {"source": "window", "minimized": True})["problem"] == "minimized"
    assert service.process(menu, (1600, 900), 1.0, window)["problem"] == "resolution"
    no_bar = service.process(menu, (1920, 1080), 1.0, window)
    assert no_bar["problem"] == "no_bar" and no_bar["diagnostics"]["brightness"] > 25
    monkeypatch.setattr(sys, "platform", "win32")
    assert service.process(menu, (1920, 1080), 1.0, {"source": "monitor"})["problem"] == "no_window"
    good = service.process(load("hud-1.png"), (1920, 1080), 1.0, window)
    assert good["problem"] is None and "wood" in good["diagnostics"]["read_fields"]
    # La imagen del diagnóstico es la última captura.
    assert service.strip_png().startswith(b"\x89PNG")


@pytest.mark.parametrize(
    "tint",
    [(1.0, 1.0, 0.75), (0.65, 0.65, 0.65), (0.9, 0.8, 0.55)],
    ids=["azul bajo", "más oscuro", "cálido y oscuro"],
)
def test_reads_tinted_or_darker_captures(tint):
    image = Image.open(FIXTURES / "hud-4.png").convert("RGB")
    channels = [band.point(lambda v, k=k: int(v * k)) for band, k in zip(image.split(), tint)]
    tinted = Image.merge("RGB", channels)
    frame = Frame(tinted.width, tinted.height, tinted.tobytes(), "RGB")
    reading = read_hud(frame, TEMPLATES)
    assert frame.gains is not None
    assert reading.in_game
    assert reading.population == (8, 15) and reading.resources["food"] == 172 and reading.clock_seconds == 173


def test_normal_captures_are_not_corrected():
    frame = load("hud-1.png")
    read_hud(frame, TEMPLATES)
    assert frame.gains is None


def test_serif_bar_is_read_and_the_service_switches_to_it(tmp_path):
    service = new_service(tmp_path)
    state = service.process(load("hud-5.png"), (1920, 1080), 1.0, {"source": "window"})
    assert state["status"] == "reading" and state["profile"] == "serif"
    assert state["resources"]["wood"] == 150 and state["population"] == {"current": 5, "cap": 5}
    assert state["villagers"] == 4 and state["idle"] == 1 and state["clock"]["text"] == "00:00:59"
    # Una barra normal vuelve a la forma normal.
    assert service.process(load("hud-4.png"), (1920, 1080), 2.0, {"source": "window"})["profile"] == "default"


def test_each_bar_shape_only_reads_well_its_own():
    # La barra normal leída como serif (y al revés) no se lee entera: así se elige la buena.
    normal_as_serif = read_hud(load("hud-4.png"), TEMPLATES, PROFILES["serif"])
    serif_as_normal = read_hud(load("hud-5.png"), TEMPLATES, PROFILES["default"])
    assert sum(1 for f in normal_as_serif.fields.values() if f.text) < 6
    assert not serif_as_normal.in_game
