"""Genera las plantillas de dígitos del HUD a partir de capturas etiquetadas.

Uso:
    python scripts/build_hud_glyphs.py tests/fixtures/hud

La carpeta tiene recortes de la franja superior (1110 x 50, de pantallas de 1920 x 1080)
y un `labels.json` con lo que dice cada región, por ejemplo {"food": "260"}. Si además hay un
`learned-glyphs.json` (el que la app guarda al aprender dígitos durante las partidas), se suman
esas plantillas. Escribe `src/aoetrainer_core/hud_glyphs.py`. No editar ese archivo a mano.
"""

from __future__ import annotations

import json
import pprint
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from aoetrainer_core.hud import REGION_BY_NAME, Frame, Template, _similarity, clock_glyphs, extract_glyphs  # noqa: E402

OUTPUT = ROOT / "src" / "aoetrainer_core" / "hud_glyphs.py"
DUPLICATE = 0.995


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
        for region_name, text in regions.items():
            region = REGION_BY_NAME[region_name]
            glyphs = extract_glyphs(frame.whiteness(region.box))
            if region.font == "clock":
                glyphs = clock_glyphs(glyphs)
            if len(glyphs) != len(text):
                raise SystemExit(f"{file_name} {region_name}: {len(glyphs)} caracteres para {text!r}")
            for glyph, label in zip(glyphs, text):
                if label == ":":
                    continue
                add(Template(label, region.font, glyph.width, glyph.height, glyph.grid))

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
