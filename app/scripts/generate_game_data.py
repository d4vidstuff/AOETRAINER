"""Genera los datos del juego que usa el coach: civilizaciones, árboles, nombres e iconos.

Fuente: SiegeEngineers/aoe2techtree (MIT), que extrae los datos y los iconos del juego.
Los iconos son de Age of Empires II © Microsoft Corporation y se usan bajo las
"Game Content Usage Rules" de Microsoft (ver app/public/game/NOTICE.md).

Uso (desde la raíz del repo):

    python app/scripts/generate_game_data.py <ruta-a-un-clon-de-aoe2techtree>

Escribe app/src/data/game-data.json, el catálogo completo del árbol (app/src/data/catalog.json y
core/src/aoetrainer_core/data/catalog.json, para el análisis de replays) y copia los iconos a
app/public/game/.
Volver a correrlo después de cada parche grande del juego.
"""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT_JSON = ROOT / "app" / "src" / "data" / "game-data.json"
OUT_ICONS = ROOT / "app" / "public" / "game"
OUT_CATALOG = [ROOT / "app" / "src" / "data" / "catalog.json", ROOT / "core" / "src" / "aoetrainer_core" / "data" / "catalog.json"]

# Unidades de economía y transporte: no cuentan como ejército en el análisis.
ECO_UNITS = {83, 293, 13, 17, 128, 545}

LOCALE = "mx"  # Español de Latinoamérica, como en el juego.

# Unidades genéricas que usa el coach (IDs del juego).
UNITS = {
    "villager": 83,
    "militia": 74, "man_at_arms": 75, "long_swordsman": 77, "two_handed": 473, "champion": 567,
    "spearman": 93, "pikeman": 358, "halberdier": 359,
    "eagle_scout": 751, "eagle_warrior": 753, "elite_eagle": 752,
    "archer": 4, "crossbowman": 24, "arbalester": 492,
    "skirmisher": 7, "elite_skirmisher": 6,
    "cavalry_archer": 39, "heavy_cavalry_archer": 474,
    "hand_cannoneer": 5,
    "scout": 448, "light_cavalry": 546, "hussar": 441,
    "knight": 38, "cavalier": 283, "paladin": 569,
    "camel": 329, "heavy_camel": 330,
    "battle_elephant": 1132, "armored_elephant": 1744,
    "champi_scout": 2550, "champi_warrior": 2552, "elite_champi_warrior": 2554,
    "slinger": 185,
    "hei_guang": 1944, "heavy_hei_guang": 1946,
    "camel_scout": 1755,
    "steppe_lancer": 1370,
    "monk": 125,
    "mangonel": 280, "onager": 550, "ram": 1258, "scorpion": 279, "trebuchet": 331,
}

TECHS = {
    "loom": 22, "wheelbarrow": 213, "hand_cart": 249, "town_watch": 8,
    "double_bit_axe": 202, "bow_saw": 203, "two_man_saw": 221,
    "horse_collar": 14, "heavy_plow": 13, "crop_rotation": 12,
    "gold_mining": 55, "gold_shaft_mining": 182, "stone_mining": 278,
    "feudal_age": 101, "castle_age": 102, "imperial_age": 103,
    "fletching": 199, "bodkin_arrow": 200, "bracer": 201,
    "padded_archer_armor": 211, "leather_archer_armor": 212, "ring_archer_armor": 219,
    "forging": 67, "iron_casting": 68, "blast_furnace": 75,
    "scale_mail": 74, "chain_mail": 76, "plate_mail": 77,
    "scale_barding": 81, "chain_barding": 82, "plate_barding": 80,
    "thumb_ring": 437, "parthian_tactics": 436, "bloodlines": 435, "husbandry": 39,
    "squires": 215, "arson": 602, "gambesons": 875, "ballistics": 93, "conscription": 315,
    "redemption": 316, "atonement": 319, "sanctity": 231, "fervor": 252,
}

BUILDINGS = {
    "town_center": 109, "house": 70, "mill": 68, "lumber_camp": 562, "mining_camp": 584,
    "farm": 50, "barracks": 12, "archery_range": 87, "stable": 101, "blacksmith": 103,
    "market": 84, "castle": 82, "monastery": 104, "siege_workshop": 49, "dock": 45,
    "palisade_wall": 72, "university": 209, "watch_tower": 79,
}

GENERIC_CASTLE_UNITS = {440, 331, 42, 1942}  # Petardo y trabuquetes.
HEROES = {1954, 1966, 1978}  # Cao Cao, Liu Bei, Sun Jian.

# Etiquetas a partir de la primera línea oficial ("Cavalry and Monk civilization").
TAG_WORDS = [
    ("Cavalry Archer", "cavalry_archer"),
    ("Foot Archer", "archer"),
    ("Counter-Units", "counter"),
    ("Cavalry", "cavalry"),
    ("Archer", "archer"),
    ("Infantry", "infantry"),
    ("Camel", "camel"),
    ("Elephant", "elephant"),
    ("Gunpowder", "gunpowder"),
    ("Monk", "monk"),
    ("Siege", "siege"),
    ("Defensive", "defensive"),
    ("Naval", "naval"),
]


def clean(text: str) -> str:
    text = re.sub(r"<br>\s*", "\n", text)
    text = re.sub(r"<[^>]+>", "", text)
    return re.sub(r"[ \t]+", " ", text).strip()


def one_line(text: str) -> str:
    return re.sub(r"\s+", " ", clean(text)).strip()


def name_of(strings: dict, entry: dict, offset: int) -> str | None:
    key = entry["LanguageNameId"]
    value = strings.get(str(key)) or strings.get(str(key + offset))
    return one_line(value) if value else None


def bonus_lines(help_text: str) -> list[str]:
    """Viñetas de bonus; une las líneas que el juego corta a mitad de una viñeta."""
    lines: list[str] = []
    continuing = False
    for raw in help_text.split("\n"):
        line = raw.strip()
        if line.startswith("•"):
            lines.append(line.lstrip("• ").strip())
            continuing = True
        elif continuing and line and not line.endswith(":"):
            lines[-1] = f"{lines[-1]} {line}"
        else:
            continuing = False
    return lines


def tags_of(first_line: str) -> list[str]:
    tags: list[str] = []
    remaining = first_line
    for word, tag in TAG_WORDS:
        if word in remaining:
            remaining = remaining.replace(word, "")
            if tag not in tags:
                tags.append(tag)
    return tags


def unit_category(unit_id: int, raw: dict) -> str:
    """Tipo de unidad según sus clases de armadura (las que usa el juego para los bonus)."""
    classes = {armour["Class"] for armour in raw.get("Armours", [])}
    if unit_id in ECO_UNITS:
        return "eco"
    if 25 in classes:
        return "monk"
    if 16 in classes and 30 not in classes:
        return "ship"
    if 17 in classes or 20 in classes:
        return "siege"
    if 28 in classes or 15 in classes:
        return "archer"
    if 8 in classes or 30 in classes or 5 in classes:
        return "cavalry"
    if 1 in classes:
        return "infantry"
    return "siege" if unit_id == 440 else "other"  # El petardo no tiene clase propia.


def main(source: Path) -> None:
    data = json.loads((source / "data" / "data.json").read_text(encoding="utf-8"))
    es = json.loads((source / "data" / "locales" / LOCALE / "strings.json").read_text(encoding="utf-8"))
    en = json.loads((source / "data" / "locales" / "en" / "strings.json").read_text(encoding="utf-8"))
    commit = subprocess.run(
        ["git", "-C", str(source), "rev-parse", "HEAD"], capture_output=True, text=True, check=True
    ).stdout.strip()

    # Los iconos se nombran por "picture_index", que solo aparece en los árboles por civ.
    pictures: dict[tuple[str, int], int] = {}
    for tree_file in (source / "data" / "trees").glob("*.json"):
        tree = json.loads(tree_file.read_text(encoding="utf-8"))
        for node in tree["buildings"] + tree["units_techs"]:
            pictures.setdefault((node["use_type"], node["node_id"]), node["picture_index"])

    def copy_icon(use_type: str, node_id: int, folder: str) -> None:
        picture = pictures.get((use_type, node_id))
        if picture is None:
            raise SystemExit(f"Sin icono para {use_type} {node_id}")
        shutil.copy2(source / "img" / use_type / f"{picture}.png", OUT_ICONS / folder / f"{node_id}.png")

    units_data = data["data"]["Unit"]
    techs_data = data["data"]["Tech"]
    buildings_data = data["data"]["Building"]
    upgrades = {int(k) for k in data["data"]["unit_upgrades"]}

    def unit_entry(unit_id: int) -> dict:
        raw = units_data[str(unit_id)]
        return {
            "id": unit_id,
            "name": name_of(es, raw, 9000),
            "name_en": name_of(en, raw, 9000),
            "cost": raw.get("Cost", {}),
            "train_time": raw.get("TrainTime"),
            "icon": f"game/units/{unit_id}.png",
        }

    units = {key: unit_entry(uid) for key, uid in UNITS.items()}
    techs = {}
    for key, tid in TECHS.items():
        raw = techs_data[str(tid)]
        techs[key] = {
            "id": tid,
            "name": name_of(es, raw, 10000),
            "name_en": name_of(en, raw, 10000),
            "cost": raw.get("Cost", {}),
            "research_time": raw.get("ResearchTime"),
            "icon": f"game/techs/{tid}.png",
        }
    buildings = {}
    for key, bid in BUILDINGS.items():
        raw = buildings_data[str(bid)]
        buildings[key] = {
            "id": bid,
            "name": name_of(es, raw, 9000),
            "name_en": name_of(en, raw, 9000),
            "icon": f"game/buildings/{bid}.png",
        }

    icon_units: set[int] = set(UNITS.values())
    civs = []
    for civ_name, civ in sorted(data["civs"].items()):
        if civ.get("era", "base") != "base":
            continue
        help_en = clean(en[str(civ["help_string_id"])])
        help_es = clean(es[str(civ["help_string_id"])])
        first_en = help_en.split("\n")[0].strip()
        start_match = re.search(r"Start with \+(\d+) Villagers?", help_en)

        tree_file = source / "data" / "trees" / f"{civ_name.upper()}.json"
        tree = json.loads(tree_file.read_text(encoding="utf-8"))
        castle_units: list[int] = []
        for building in tree["buildings"]:
            if building["building_id"] != 82:
                continue
            for row in building["grid"]:
                for cell in row:
                    if cell and cell.startswith("Unit_"):
                        unit_id = int(cell.split("_")[1])
                        if unit_id in GENERIC_CASTLE_UNITS or unit_id in HEROES or unit_id in upgrades:
                            continue
                        if (name_of(en, units_data[str(unit_id)], 9000) or "").startswith("Elite "):
                            continue
                        if unit_id not in castle_units:
                            castle_units.append(unit_id)
        unique = []
        for unit_id in castle_units:
            entry = unit_entry(unit_id)
            unique.append({"id": unit_id, "name": entry["name"], "name_en": entry["name_en"], "icon": entry["icon"]})
            icon_units.add(unit_id)

        available_units = set(civ["Unit"])
        available_techs = set(civ["Tech"])
        civs.append(
            {
                "key": civ_name.lower(),
                "name": one_line(es[str(civ["name_string_id"])]),
                "name_en": one_line(en[str(civ["name_string_id"])]),
                "icon": f"game/civs/{civ_name.lower()}.png",
                "tags": tags_of(first_en),
                "description": help_es.split("\n")[0].strip(),
                "help": help_es,
                # Líneas de bonus en inglés y en español, alineadas, para buscar palabras clave.
                "bonuses_en": bonus_lines(help_en),
                "bonuses": bonus_lines(help_es) if len(bonus_lines(help_es)) == len(bonus_lines(help_en)) else [],
                "start_villagers": 3 + (int(start_match.group(1)) if start_match else 0),
                "unique_units": unique,
                "units": sorted(key for key, uid in UNITS.items() if uid in available_units),
                "techs": sorted(key for key, tid in TECHS.items() if tid in available_techs),
            }
        )

    # Catálogo de todo el árbol (todas las civs): nombre en español, tipo de unidad e icono por ID.
    # Lo usan el análisis de replays (núcleo) y el informe (app) para lo que no está arriba.
    catalog: dict[str, dict[str, object]] = {"units": {}, "buildings": {}, "techs": {}}
    catalog_icons: set[tuple[str, int, str]] = set()
    for (use_type, node_id), _picture in sorted(pictures.items()):
        if use_type == "Unit" and str(node_id) in units_data:
            raw = units_data[str(node_id)]
            name = name_of(es, raw, 9000)
            if name:
                catalog["units"][str(node_id)] = {"name": name, "cat": unit_category(node_id, raw)}
                catalog_icons.add(("Unit", node_id, "units"))
        elif use_type == "Building" and str(node_id) in buildings_data:
            name = name_of(es, buildings_data[str(node_id)], 9000)
            if name:
                catalog["buildings"][str(node_id)] = name
                catalog_icons.add(("Building", node_id, "buildings"))
        elif use_type == "Tech" and str(node_id) in techs_data:
            name = name_of(es, techs_data[str(node_id)], 10000)
            if name:
                catalog["techs"][str(node_id)] = name
                catalog_icons.add(("Tech", node_id, "techs"))
    # Las mejoras de unidad ("Caballería ligera", "Alabardero") son tecnologías sin icono propio:
    # se nombran como la unidad a la que mejoran y usan su icono.
    tech_units: dict[str, int] = {}
    for unit_key, upgrade in data["data"]["unit_upgrades"].items():
        unit_id = int(unit_key)
        if str(unit_id) in catalog["units"]:
            catalog["techs"][str(upgrade["ID"])] = catalog["units"][str(unit_id)]["name"]  # type: ignore[index]
            tech_units[str(upgrade["ID"])] = unit_id
    catalog["tech_units"] = tech_units  # type: ignore[assignment]
    catalog_text = json.dumps({"source": commit, **catalog}, ensure_ascii=False, separators=(",", ":"), sort_keys=True) + "\n"
    for path in OUT_CATALOG:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(catalog_text, encoding="utf-8")

    payload = {
        "source": {"repository": "https://github.com/SiegeEngineers/aoe2techtree", "commit": commit},
        "civs": civs,
        "units": units,
        "techs": techs,
        "buildings": buildings,
    }
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    for folder in ("civs", "units", "techs", "buildings", "ages"):
        target = OUT_ICONS / folder
        if target.exists():
            shutil.rmtree(target)
        target.mkdir(parents=True)
    for civ in civs:
        shutil.copy2(source / "img" / "Civs" / f"{civ['key']}.png", OUT_ICONS / "civs" / f"{civ['key']}.png")
    for unit_id in sorted(icon_units):
        copy_icon("Unit", unit_id, "units")
    for tid in TECHS.values():
        copy_icon("Tech", tid, "techs")
    for bid in BUILDINGS.values():
        copy_icon("Building", bid, "buildings")
    for use_type, node_id, folder in sorted(catalog_icons):
        copy_icon(use_type, node_id, folder)
    for age in ("dark", "feudal", "castle", "imperial"):
        shutil.copy2(source / "img" / "Ages" / f"base_{age}_age.png", OUT_ICONS / "ages" / f"{age}.png")

    print(
        f"{len(civs)} civilizaciones; catálogo: {len(catalog['units'])} unidades, "
        f"{len(catalog['buildings'])} edificios, {len(catalog['techs'])} tecnologías; commit {commit[:10]}"
    )


if __name__ == "__main__":
    main(Path(sys.argv[1]).resolve())
