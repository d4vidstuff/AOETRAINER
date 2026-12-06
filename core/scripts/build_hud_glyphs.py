"""Genera las plantillas de dígitos del HUD a partir de capturas etiquetadas.

Uso:
    python scripts/build_hud_glyphs.py tests/fixtures/hud

La carpeta tiene recortes de la franja superior (1110 x 50, de pantallas de 1920 x 1080)
y un `labels.json` con lo que dice cada región, por ejemplo {"food": "260"}. Si además hay un
`learned-glyphs.json` (el que la app guarda al aprender dígitos durante las partidas), se suman
esas plantillas. Las capturas de la barra con letra serif llevan "_profile": "serif" en sus
etiquetas; para los dígitos de esa letra que no aparecen en ninguna captura se dibujan con
Liberation Serif Bold (la Times libre; ruta en la variable SERIF_FONT si no está en la del
sistema). Escribe `src/aoetrainer_core/hud_glyphs.py`. No editar ese archivo a mano.
"""

from __future__ import annotations

import json
import pprint
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

import os  # noqa: E402

from PIL import ImageDraw, ImageFont  # noqa: E402

from aoetrainer_core.hud import (  # noqa: E402
    PROFILES,
    Frame,
    Region,
    Template,
    _similarity,
    clock_glyphs,
    extract_glyphs,
    is_clock_font,
)

OUTPUT = ROOT / "src" / "aoetrainer_core" / "hud_glyphs.py"
DUPLICATE = 0.995
SERIF_FONT = os.environ.get("SERIF_FONT", "/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf")
# Tamaños en los que la Times queda de 11 y 12 píxeles de alto, como en la barra.
SERIF_SIZES = (17, 18)
SERIF_TEXT = "0123456789/"


def serif_templates() -> list[Template]:
    """Dígitos dibujados con la Times, para las tres fuentes de la barra serif."""
    if not Path(SERIF_FONT).exists():
        raise SystemExit(f"Falta la fuente {SERIF_FONT} (Liberation Serif Bold); indicala con SERIF_FONT")
    result = []
    for size in SERIF_SIZES:
        font = ImageFont.truetype(SERIF_FONT, size)
        canvas = Image.new("RGB", (40 * len(SERIF_TEXT), 40), (30, 30, 30))
        draw = ImageDraw.Draw(canvas)
        for index, char in enumerate(SERIF_TEXT):
            draw.text((10 + 40 * index, 8), char, font=font, fill=(255, 255, 255))
        frame = Frame(canvas.width, canvas.height, canvas.tobytes(), "RGB")
        glyphs = extract_glyphs(frame.region_values(Region("sintetico", "serif_big", (0, 0, canvas.width, canvas.height), "max", 160)))
        if len(glyphs) != len(SERIF_TEXT):
            raise SystemExit(f"Times {size}: {len(glyphs)} caracteres para {SERIF_TEXT!r}")
        for glyph, label in zip(glyphs, SERIF_TEXT):
            for font_name in ("serif_big", "serif_clock", "serif_small"):
                result.append(Template(label, font_name, glyph.width, glyph.height, glyph.grid))
    return result


def load_frame(path: Path) -> Frame:
    image = Image.open(path).convert("RGB")
    return Frame(image.width, image.height, image.tobytes(), "RGB")


def main(folder: str) -> None:
    base = Path(folder)
    labels: dict[str, dict[str, str]] = json.loads((base / "labels.json").read_text(encoding="utf-8"))
    templates: list[Template] = []

    def add(candidate: Template) -> None:
        duplicate = any(
            t.label == candidate.label
            and t.font == candidate.font
            and (t.width, t.height) == (candidate.width, candidate.height)
            and _similarity(t.grid, candidate.grid) >= DUPLICATE
            for t in templates
        )
        if not duplicate:
            templates.append(candidate)

    for file_name, regions in sorted(labels.items()):
        frame = load_frame(base / file_name)
        regions = dict(regions)
        profile = PROFILES[regions.pop("_profile", "default")]
        by_name = {region.name: region for region in profile}
        frame.calibrate([region.box for region in profile])
        for region_name, text in regions.items():
            region = by_name[region_name]
            glyphs = extract_glyphs(frame.region_values(region))
            if is_clock_font(region.font):
                glyphs = clock_glyphs(glyphs)
            if len(glyphs) != len(text):
                raise SystemExit(f"{file_name} {region_name}: {len(glyphs)} caracteres para {text!r}")
            for glyph, label in zip(glyphs, text):
                if label == ":":
                    continue
                add(Template(label, region.font, glyph.width, glyph.height, glyph.grid))

    # Primero las muestras reales; los dígitos dibujados completan los que faltan.
    for template in serif_templates():
        add(template)

    learned_path = base / "learned-glyphs.json"
    if learned_path.exists():
        learned = json.loads(learned_path.read_text(encoding="utf-8"))
        if learned.get("screen") != [1920, 1080]:
            raise SystemExit(f"{learned_path.name}: resolución {learned.get('screen')}, se esperaba [1920, 1080]")
        for font, items in learned["fonts"].items():
            for item in items:
                add(Template(item["label"], font, item["w"], item["h"], tuple(item["grid"])))

    fonts: dict[str, list[dict]] = {}
    for t in sorted(templates, key=lambda t: (t.font, t.label, t.width, t.height)):
        fonts.setdefault(t.font, []).append({"label": t.label, "w": t.width, "h": t.height, "grid": list(t.grid)})
    data = {"version": 1, "screen": [1920, 1080], "fonts": fonts}
    header = (
        '"""Plantillas de dígitos del HUD (1920 x 1080).\n\n'
        "Generado por scripts/build_hud_glyphs.py a partir de tests/fixtures/hud. No editar a mano.\n"
        '"""\n\n'
    )
    OUTPUT.write_text(header + "GLYPHS = " + pprint.pformat(data, width=110, compact=True) + "\n", encoding="utf-8")
    summary = {font: "".join(sorted({item["label"] for item in items})) for font, items in fonts.items()}
    print(f"{len(templates)} plantillas: {summary}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    main(sys.argv[1])
