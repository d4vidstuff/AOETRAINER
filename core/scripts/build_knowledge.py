"""Genera la sección de civilizaciones de la base de conocimiento del coach.

Uso:
    python scripts/build_knowledge.py

Lee app/src/data/game-data.json (generado desde aoe2techtree, textos oficiales del juego
en español) y escribe src/aoetrainer_core/coach/knowledge/civilizaciones.md con una sección
por civilización: bonus, unidades y tecnologías únicas y bono de equipo. El coach usa estos
datos en vez de su memoria para no inventar bonus. No editar el .md a mano.
"""

from __future__ import annotations

import json
import re
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
GAME_DATA = ROOT / "app" / "src" / "data" / "game-data.json"
OUTPUT = ROOT / "core" / "src" / "aoetrainer_core" / "coach" / "knowledge" / "civilizaciones.md"

TAGS = {
    "cavalry": "caballería",
    "cavalry_archer": "arqueros a caballo",
    "archer": "arqueros",
    "infantry": "infantería",
    "camel": "camellos",
    "elephant": "elefantes",
    "gunpowder": "pólvora",
    "monk": "monjes",
    "siege": "asedio",
    "defensive": "defensiva",
    "naval": "naval",
    "counter": "contraunidades",
}


def plain(text: str) -> str:
    text = unicodedata.normalize("NFD", text.lower())
    return "".join(c for c in text if unicodedata.category(c) != "Mn")


def keywords(civ: dict) -> list[str]:
    words = {plain(civ["name"]), plain(civ["name_en"]), civ["key"].replace("_", " ")}
    # Singular aproximado ("francos" -> "franco") para preguntas como "soy franco".
    for word in list(words):
        if word.endswith("s") and len(word) > 4:
            words.add(word[:-1])
        if word.endswith("es") and len(word) > 5:
            words.add(word[:-2])
    return sorted(w for w in words if w)


def clean_help(text: str) -> str:
    text = text.replace("\r\n", "\n")
    text = re.sub(r"•\s*", "- ", text)
    lines = [line.rstrip() for line in text.splitlines()]
    # Sin líneas vacías repetidas.
    out: list[str] = []
    for line in lines:
        if line == "" and (not out or out[-1] == ""):
            continue
        out.append(line)
    return "\n".join(out).strip()


def main() -> None:
    data = json.loads(GAME_DATA.read_text(encoding="utf-8"))
    commit = data["source"]["commit"][:7]
    lines = [
        "# Civilizaciones de AoE2 DE (generado por scripts/build_knowledge.py; no editar a mano)",
        f"# Fuente: textos oficiales del juego en español vía aoe2techtree ({commit}).",
        "",
    ]
    for civ in sorted(data["civs"], key=lambda c: plain(c["name"])):
        tags = ", ".join(TAGS.get(t, t) for t in civ["tags"])
        lines.append(f"## {civ['name']} ({civ['name_en']}) [{', '.join(keywords(civ))}]")
        if tags:
            lines.append(f"Tipo: {tags}. Empieza con {civ['start_villagers']} aldeanos.")
        lines.append(clean_help(civ["help"]))
        lines.append("")
    OUTPUT.write_text("\n".join(lines), encoding="utf-8")
    print(f"{len(data['civs'])} civilizaciones -> {OUTPUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
