"""Carpetas de datos de la app (%LOCALAPPDATA%\\AOETRAINER en Windows)."""

from __future__ import annotations

import os
from pathlib import Path

PACKAGE_DIR = Path(__file__).resolve().parent
COACH_DATA = PACKAGE_DIR / "coach"


def app_dir() -> Path:
    base = os.environ.get("LOCALAPPDATA") or os.path.join(Path.home(), ".local", "state")
    return Path(base) / "AOETRAINER"


def data_path(*parts: str) -> Path:
    return app_dir().joinpath(*parts)
