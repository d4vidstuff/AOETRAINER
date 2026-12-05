"""Coach con modelo de lenguaje local (Ollama + Qwen 3 4B).

- El modelo no viene con la app: vive en Ollama, en la PC del usuario.
- Si Ollama no está, la app descarga el instalador oficial (última release en GitHub,
  verificada con SHA-256) y lo abre.
- El modelo base se descarga directo del registro de Ollama a la carpeta de modelos de
  Ollama (así se puede pausar, detener y limitar la velocidad) y después se crea
  "aoe2-coach" con el Modelfile del coach (coach/Modelfile).
- Descargar el modelo requiere 8 GB de VRAM (ver gpu.py).
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Callable, Iterator

from . import gpu
from .downloads import DownloadItem, DownloadJob
from .paths import COACH_DATA, data_path

COACH_MODEL = "aoe2-coach"
REGISTRY = "https://registry.ollama.ai"
OLLAMA_RELEASE_API = "https://api.github.com/repos/ollama/ollama/releases/latest"
INSTALLER_NAME = "OllamaSetup.exe"
MANIFEST_ACCEPT = "application/vnd.docker.distribution.manifest.v2+json"


class LlmError(Exception):
    pass


# --- Modelfile ---


def read_modelfile(path: Path | None = None) -> dict[str, Any]:
    """FROM, PARAMETER y SYSTEM del Modelfile del coach."""
    text = (path or COACH_DATA / "Modelfile").read_text(encoding="utf-8-sig")
    base = re.search(r"^FROM\s+(\S+)", text, re.M)
    system = re.search(r'^SYSTEM\s+"""(.*?)"""', text, re.M | re.S)
    parameters: dict[str, Any] = {}
    for key, value in re.findall(r"^PARAMETER\s+(\S+)\s+(.+?)\s*$", text, re.M):
        try:
            parameters[key] = int(value)
        except ValueError:
            try:
                parameters[key] = float(value)
            except ValueError:
                parameters[key] = value.strip('"')
    if not base:
        raise LlmError("El Modelfile no tiene FROM.")
    return {"base": base.group(1), "system": system.group(1).strip() if system else "", "parameters": parameters, "text": text}


def split_model(name: str) -> tuple[str, str, str]:
    """"qwen3:4b-instruct" -> ("library", "qwen3", "4b-instruct")."""
    repo, _, tag = name.partition(":")
    namespace, _, model = repo.rpartition("/")
    return namespace or "library", model, tag or "latest"


# --- Ollama ---


def ollama_url() -> str:
    host = os.environ.get("OLLAMA_HOST", "").strip()
    if not host:
        return "http://127.0.0.1:11434"
    if not host.startswith("http"):
        host = "http://" + host
    host = host.replace("0.0.0.0", "127.0.0.1")
    return host.rstrip("/") if re.search(r":\d+$", host) else host.rstrip("/") + ":11434"


def models_dir() -> Path:
    custom = os.environ.get("OLLAMA_MODELS")
    return Path(custom) if custom else Path.home() / ".ollama" / "models"


def find_ollama() -> Path | None:
    found = shutil.which("ollama")
    if found:
        return Path(found)
    candidates = []
    if os.environ.get("LOCALAPPDATA"):
        candidates.append(Path(os.environ["LOCALAPPDATA"]) / "Programs" / "Ollama" / "ollama.exe")
    candidates += [Path("/usr/local/bin/ollama"), Path("/usr/bin/ollama")]
    return next((c for c in candidates if c.is_file()), None)


def _request(path: str, payload: dict | None = None, timeout: float = 10) -> Any:
    data = json.dumps(payload).encode() if payload is not None else None
    request = urllib.request.Request(
        ollama_url() + path, data=data, headers={"Content-Type": "application/json"}, method="POST" if data else "GET"
    )
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.loads(response.read() or b"{}")


def server_version() -> str | None:
    try:
        return _request("/api/version", timeout=2).get("version")
    except (urllib.error.URLError, OSError, ValueError):
        return None


def list_models() -> list[str]:
    try:
        return [m["name"] for m in _request("/api/tags", timeout=5).get("models", [])]
    except (urllib.error.URLError, OSError, ValueError, KeyError):
        return []


def has_model(models: list[str], name: str) -> bool:
    wanted = name if ":" in name else name + ":latest"
    return any(m == name or m == wanted for m in models)


def start_server(exe: Path | None = None, wait: float = 20) -> bool:
    if server_version():
        return True
    exe = exe or find_ollama()
    if not exe:
        return False
    flags = 0
    if sys.platform == "win32":
        flags = subprocess.CREATE_NO_WINDOW | subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP
    try:
        subprocess.Popen(
            [str(exe), "serve"],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            creationflags=flags,
            start_new_session=sys.platform != "win32",
        )
    except OSError:
        return False
    deadline = time.monotonic() + wait
    while time.monotonic() < deadline:
        if server_version():
            return True
        time.sleep(0.5)
    return False


def create_coach(modelfile: dict[str, Any]) -> None:
    """Crea aoe2-coach a partir del modelo base ya descargado."""
    payload = {
        "model": COACH_MODEL,
        "from": modelfile["base"],
        "system": modelfile["system"],
        "parameters": modelfile["parameters"],
        "stream": False,
    }
    try:
        _request("/api/create", payload, timeout=600)
    except urllib.error.HTTPError:
        # Versiones viejas de Ollama solo aceptan el Modelfile como texto.
        _request("/api/create", {"name": COACH_MODEL, "modelfile": modelfile["text"], "stream": False}, timeout=600)


# --- Descargas ---


def http_json(url: str, headers: dict[str, str] | None = None, timeout: float = 20) -> Any:
    request = urllib.request.Request(url, headers={"User-Agent": "AOETRAINER", **(headers or {})})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.loads(response.read())


def model_download(
    base: str, limit_kbps: int | None, on_done: Callable[[DownloadJob], None], fetch: Callable[..., Any] = http_json
) -> DownloadJob:
    namespace, model, tag = split_model(base)
    manifest = fetch(f"{REGISTRY}/v2/{namespace}/{model}/manifests/{tag}", {"Accept": MANIFEST_ACCEPT})
    layers = [manifest["config"], *manifest["layers"]]
    blobs = models_dir() / "blobs"
    items = []
    for layer in layers:
        digest = layer["digest"]
        algo, _, hexdigest = digest.partition(":")
        if algo != "sha256" or not re.fullmatch(r"[0-9a-f]{64}", hexdigest):
            raise LlmError("El registro devolvió un archivo con un formato inesperado.")
        items.append(
            DownloadItem(
                url=f"{REGISTRY}/v2/{namespace}/{model}/blobs/{digest}",
                dest=blobs / f"sha256-{hexdigest}",
                size=int(layer["size"]),
                sha256=hexdigest,
            )
        )

    def finish(job: DownloadJob) -> None:
        # Con todos los archivos verificados se registra el modelo como lo hace "ollama pull".
        target = models_dir() / "manifests" / "registry.ollama.ai" / namespace / model / tag
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps(manifest), encoding="utf-8")
        on_done(job)

    return DownloadJob("model", items, limit_kbps, on_done=finish)


def installer_download(limit_kbps: int | None, on_done: Callable[[DownloadJob], None], fetch: Callable[..., Any] = http_json) -> DownloadJob:
    release = fetch(OLLAMA_RELEASE_API, {"Accept": "application/vnd.github+json"})
    asset = next((a for a in release.get("assets", []) if a.get("name") == INSTALLER_NAME), None)
    if not asset:
        raise LlmError("No encontré el instalador de Ollama en su última versión.")
    digest = asset.get("digest") or ""
    sha = digest.split(":", 1)[1] if digest.startswith("sha256:") else None
    item = DownloadItem(
        url=asset["browser_download_url"],
        dest=data_path("downloads", INSTALLER_NAME),
        size=int(asset["size"]) if asset.get("size") else None,
        sha256=sha,
    )
    return DownloadJob("installer", [item], limit_kbps, on_done=on_done)


def run_installer(path: Path) -> None:  # pragma: no cover - solo Windows
    if sys.platform != "win32":
        raise LlmError("El instalador de Ollama es para Windows.")
    os.startfile(str(path))  # noqa: S606 - instalador oficial descargado y verificado


# --- Estado y control ---


class CoachService:
    def __init__(self, vram: Callable[[], dict] = gpu.vram_report) -> None:
        self._vram = vram
        self._vram_cache: dict | None = None
        self.jobs: dict[str, DownloadJob] = {}
        self.modelfile = read_modelfile()
        self.message: str | None = None

    def vram(self) -> dict:
        if self._vram_cache is None:
            self._vram_cache = self._vram()
        return self._vram_cache

    def status(self) -> dict[str, Any]:
        exe = find_ollama()
        version = server_version()
        models = list_models() if version else []
        return {
            "ollama": {"installed": bool(exe or version), "path": str(exe) if exe else None, "running": bool(version), "version": version},
            "model": {
                "coach": COACH_MODEL,
                "base": self.modelfile["base"],
                "coach_ready": has_model(models, COACH_MODEL),
                "base_ready": has_model(models, self.modelfile["base"]),
            },
            "vram": self.vram(),
            "jobs": {name: job.snapshot() for name, job in self.jobs.items()},
            "message": self.message,
        }

    def start_ollama(self) -> bool:
        return start_server()

    def _job(self, name: str) -> DownloadJob | None:
        job = self.jobs.get(name)
        return job if job and job.active else None

    def download_installer(self, limit_kbps: int | None) -> dict:
        if self._job("installer"):
            raise LlmError("Ya se está descargando el instalador.")

        def done(job: DownloadJob) -> None:
            run_installer(job.items[0].dest)

        self.jobs["installer"] = installer_download(limit_kbps, done).start()
        return self.jobs["installer"].snapshot()

    def download_model(self, limit_kbps: int | None) -> dict:
        if self._job("model"):
            raise LlmError("Ya se está descargando el modelo.")
        if not self.vram()["enough"]:
            raise LlmError(f"Hace falta una placa de video con {gpu.REQUIRED_VRAM_GB} GB de VRAM o más para usar el coach.")
        if not start_server():
            raise LlmError("Ollama no está funcionando. Instalalo o abrilo y probá de nuevo.")

        def done(job: DownloadJob) -> None:
            if not start_server():
                raise LlmError("Se descargó el modelo, pero Ollama no responde para terminar de instalarlo.")
            create_coach(self.modelfile)

        self.jobs["model"] = model_download(self.modelfile["base"], limit_kbps, done).start()
        return self.jobs["model"].snapshot()

    def control(self, name: str, action: str, limit_kbps: int | None = None) -> dict:
        job = self.jobs.get(name)
        if not job:
            raise KeyError(name)
        if action == "pause":
            job.pause()
        elif action == "resume":
            job.resume()
        elif action == "cancel":
            job.cancel()
        elif action == "limit":
            job.set_limit(limit_kbps)
        else:
            raise ValueError(action)
        return job.snapshot()

    def create_from_existing_base(self) -> None:
        """Si el modelo base ya está en Ollama, solo falta crear aoe2-coach."""
        if not start_server():
            raise LlmError("Ollama no está funcionando.")
        create_coach(self.modelfile)


# --- Chat ---


def chat_stream(
    messages: list[dict[str, str]],
    model: str = COACH_MODEL,
    opener=None,
    options: dict | None = None,
    keep_alive: str | None = None,
) -> Iterator[str]:
    """Pedazos de la respuesta del modelo a medida que se generan."""
    payload: dict = {"model": model, "messages": messages, "stream": True}
    if options:
        payload["options"] = options
    if keep_alive:
        # Durante la partida el modelo queda cargado para que cada consejo salga rápido.
        payload["keep_alive"] = keep_alive
    request = urllib.request.Request(
        ollama_url() + "/api/chat", data=json.dumps(payload).encode(), headers={"Content-Type": "application/json"}
    )
    open_ = opener or (lambda req: urllib.request.urlopen(req, timeout=300))
    with open_(request) as response:
        for line in response:
            if not line.strip():
                continue
            data = json.loads(line)
            if data.get("error"):
                raise LlmError(data["error"])
            piece = data.get("message", {}).get("content", "")
            if piece:
                yield piece
            if data.get("done"):
                break
