"""Empaqueta el núcleo como un ejecutable único y lo deja donde Tauri lo busca.

Uso (desde la carpeta core, con las dependencias de desarrollo instaladas):

    python scripts/build_sidecar.py

Tauri exige que el binario lleve el "target triple" de Rust en el nombre, por ejemplo
app/src-tauri/binaries/aoetrainer-core-x86_64-pc-windows-msvc.exe
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path

CORE = Path(__file__).resolve().parents[1]
REPO = CORE.parent
BINARIES = REPO / "app" / "src-tauri" / "binaries"
NAME = "aoetrainer-core"


def target_triple() -> str:
    output = subprocess.run(["rustc", "-vV"], check=True, capture_output=True, text=True).stdout
    for line in output.splitlines():
        if line.startswith("host:"):
            return line.split(":", 1)[1].strip()
    raise RuntimeError("No se encontró el target triple en la salida de rustc -vV")


def main() -> None:
    build = CORE / "build"
    dist = CORE / "dist"
    command = [
        sys.executable,
        "-m",
        "PyInstaller",
        "--noconfirm",
        "--clean",
        "--onefile",
        "--name",
        NAME,
        "--distpath",
        str(dist),
        "--workpath",
        str(build / "pyinstaller"),
        "--specpath",
        str(build),
        # Datos de referencia del juego (civilizaciones, tecnologías, mapas).
        # mgz importa aocref solo por nombre, así que hay que incluir el paquete
        # además de sus archivos JSON.
        "--hidden-import",
        "aocref",
        "--collect-data",
        "aocref",
        # Los parsers se importan dentro de funciones; se declaran para no depender
        # del análisis estático.
        "--hidden-import",
        "aoe2rec_py",
        "--hidden-import",
        "mgz.common.chat",
        # uvicorn importa sus implementaciones por nombre en tiempo de ejecución.
        "--collect-submodules",
        "uvicorn",
        # mss elige la implementación de captura según el sistema (mss.windows, ...).
        "--collect-submodules",
        "mss",
        # Modelfile, conocimiento y referencias PRO del coach con IA.
        "--add-data",
        f"{CORE / 'src' / 'aoetrainer_core' / 'coach'}{os.pathsep}aoetrainer_core/coach",
        # Catálogo del árbol del juego (nombres en español) para el análisis de replays.
        "--add-data",
        f"{CORE / 'src' / 'aoetrainer_core' / 'data'}{os.pathsep}aoetrainer_core/data",
    ]
    if sys.platform == "win32":
        # Sin ventana de consola al lanzarlo desde la app.
        command.append("--noconsole")
    command.append(str(CORE / "src" / "aoetrainer_core" / "__main__.py"))
    subprocess.run(command, check=True, cwd=CORE)

    suffix = ".exe" if sys.platform == "win32" else ""
    built = dist / f"{NAME}{suffix}"
    BINARIES.mkdir(parents=True, exist_ok=True)
    target = BINARIES / f"{NAME}-{target_triple()}{suffix}"
    shutil.copy2(built, target)
    print(f"Sidecar listo: {target}")


if __name__ == "__main__":
    main()
