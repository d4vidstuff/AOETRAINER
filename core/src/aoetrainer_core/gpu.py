"""Memoria de video (VRAM) de las placas de la PC.

El coach con Qwen 3 4B se puede descargar solo con 8 GB de VRAM o más.

En Windows se lee del registro: cada placa de video guarda su memoria dedicada en
`HardwareInformation.qwMemorySize` (64 bits, exacta arriba de 4 GB; WMI la corta en 4 GB).
Si no está, se prueba `HardwareInformation.MemorySize` y, para placas NVIDIA, `nvidia-smi`.
"""

from __future__ import annotations

import shutil
import subprocess
import sys
from dataclasses import asdict, dataclass

GIB = 1024**3
REQUIRED_VRAM_GB = 8
# Las placas de 8 GB a veces informan un poco menos (por ejemplo 7,98 GiB).
REQUIRED_VRAM_BYTES = int(REQUIRED_VRAM_GB * GIB * 0.97)

DISPLAY_CLASS = r"SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}"


@dataclass
class Gpu:
    name: str
    vram_bytes: int

    @property
    def vram_gb(self) -> float:
        return round(self.vram_bytes / GIB, 1)


def _to_int(value: object) -> int | None:
    if isinstance(value, int):
        return value
    if isinstance(value, (bytes, bytearray)) and value:
        return int.from_bytes(value[:8], "little")
    return None


def _registry_gpus() -> list[Gpu]:  # pragma: no cover - solo Windows
    import winreg

    gpus: list[Gpu] = []
    try:
        root = winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, DISPLAY_CLASS)
    except OSError:
        return gpus
    index = 0
    while True:
        try:
            sub = winreg.EnumKey(root, index)
        except OSError:
            break
        index += 1
        if not sub.isdigit():
            continue
        try:
            key = winreg.OpenKey(root, sub)
        except OSError:
            continue
        values: dict[str, object] = {}
        for name in ("DriverDesc", "HardwareInformation.qwMemorySize", "HardwareInformation.MemorySize"):
            try:
                values[name] = winreg.QueryValueEx(key, name)[0]
            except OSError:
                pass
        memory = _to_int(values.get("HardwareInformation.qwMemorySize")) or _to_int(values.get("HardwareInformation.MemorySize"))
        if memory:
            gpus.append(Gpu(str(values.get("DriverDesc") or "Placa de video"), memory))
    return gpus


def parse_nvidia_smi(output: str) -> list[Gpu]:
    gpus = []
    for line in output.strip().splitlines():
        parts = [p.strip() for p in line.split(",")]
        if len(parts) >= 2 and parts[1].isdigit():
            gpus.append(Gpu(parts[0], int(parts[1]) * 1024 * 1024))
    return gpus


def _nvidia_gpus() -> list[Gpu]:
    exe = shutil.which("nvidia-smi")
    if not exe:
        return []
    try:
        result = subprocess.run(
            [exe, "--query-gpu=name,memory.total", "--format=csv,noheader,nounits"],
            capture_output=True,
            text=True,
            timeout=10,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except (OSError, subprocess.SubprocessError):
        return []
    return parse_nvidia_smi(result.stdout) if result.returncode == 0 else []


def detect_gpus() -> list[Gpu]:
    gpus: list[Gpu] = []
    if sys.platform == "win32":
        gpus = _registry_gpus()
    if not gpus:
        gpus = _nvidia_gpus()
    # Sin repetir la misma placa (el registro a veces la lista dos veces).
    unique: dict[tuple[str, int], Gpu] = {}
    for gpu in gpus:
        unique[(gpu.name, gpu.vram_bytes)] = gpu
    return sorted(unique.values(), key=lambda g: g.vram_bytes, reverse=True)


def vram_report(gpus: list[Gpu] | None = None) -> dict:
    gpus = detect_gpus() if gpus is None else gpus
    best = gpus[0] if gpus else None
    return {
        "gpus": [{**asdict(g), "vram_gb": g.vram_gb} for g in gpus],
        "best": {**asdict(best), "vram_gb": best.vram_gb} if best else None,
        "required_gb": REQUIRED_VRAM_GB,
        "enough": bool(best and best.vram_bytes >= REQUIRED_VRAM_BYTES),
    }
