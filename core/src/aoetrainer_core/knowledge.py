"""Base de conocimiento del coach: secciones Markdown que se inyectan como CONTEXTO.

Formato (el mismo de aoe2-coach): cada sección empieza con `## Título [clave1, clave2]`.
Se buscan las secciones cuyas claves aparecen en la pregunta (sin tildes ni mayúsculas).

Fuentes, en orden: las que vienen con la app (coach/knowledge) y las que genera el usuario
en %LOCALAPPDATA%\\AOETRAINER\\knowledge. Un archivo del usuario con el mismo nombre
reemplaza al de la app (por ejemplo pros.md al actualizar las referencias PRO).
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from pathlib import Path

from .paths import COACH_DATA, data_path

MAX_SECTIONS = 5
MAX_CHARS = 7000


@dataclass(frozen=True)
class Section:
    source: str
    title: str
    keywords: tuple[str, ...]
    text: str


def normalize(text: str) -> str:
    text = unicodedata.normalize("NFD", text.lower())
    return "".join(c for c in text if unicodedata.category(c) != "Mn")


def bundled_dir() -> Path:
    return COACH_DATA / "knowledge"


def user_dir() -> Path:
    return data_path("knowledge")


def knowledge_files(bundled: Path | None = None, user: Path | None = None) -> list[Path]:
    files: dict[str, Path] = {}
    for folder in (bundled or bundled_dir(), user or user_dir()):
        if folder.is_dir():
            for path in sorted(folder.glob("*.md")):
                files[path.name] = path
    return [files[name] for name in sorted(files)]


def parse_sections(text: str, source: str) -> list[Section]:
    sections = []
    for block in re.split(r"^## ", text.replace("\r\n", "\n"), flags=re.M)[1:]:
        header = block.splitlines()[0]
        found = re.search(r"\[(.*?)\]", header)
        keywords = tuple(normalize(k.strip()) for k in found.group(1).split(",") if k.strip()) if found else ()
        title = re.sub(r"\s*\[.*?\]\s*$", "", header).strip()
        sections.append(Section(source, title, keywords, "## " + block.strip()))
    return sections


def load_sections(files: list[Path] | None = None) -> list[Section]:
    sections: list[Section] = []
    for path in files if files is not None else knowledge_files():
        try:
            sections += parse_sections(path.read_text(encoding="utf-8-sig"), path.name)
        except OSError:
            continue
    return sections


def retrieve(question: str, sections: list[Section], limit: int = MAX_SECTIONS, max_chars: int = MAX_CHARS) -> list[Section]:
    """Secciones con más claves presentes en la pregunta, sin pasarse de `max_chars`."""
    q = normalize(question)
    scored = []
    for index, section in enumerate(sections):
        score = sum(1 for k in section.keywords if re.search(r"\b" + re.escape(k) + r"\b", q))
        if score:
            scored.append((-score, index, section))
    scored.sort()
    chosen: list[Section] = []
    used = 0
    for _, _, section in scored:
        if len(chosen) >= limit:
            break
        if used + len(section.text) > max_chars and chosen:
            continue
        chosen.append(section)
        used += len(section.text)
    return chosen
