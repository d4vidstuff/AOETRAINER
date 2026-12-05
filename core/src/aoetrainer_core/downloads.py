"""Descargas grandes en segundo plano: el instalador de Ollama y el modelo de lenguaje.

Cada descarga es un `DownloadJob` con uno o más archivos. Se puede pausar, reanudar,
detener y limitar la velocidad (KB/s) mientras corre. Los archivos se bajan a `.part` y
se retoman donde quedaron (encabezado Range). Si el archivo trae SHA-256, se verifica al
terminar; si no coincide, se borra y la descarga falla.
"""

from __future__ import annotations

import hashlib
import os
import threading
import time
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable

from . import __version__

CHUNK = 64 * 1024
TIMEOUT = 30
USER_AGENT = f"AOETRAINER/{__version__} (+https://github.com/d4vidstuff/AOETRAINER)"


@dataclass
class DownloadItem:
    url: str
    dest: Path
    size: int | None = None
    sha256: str | None = None  # hex en minúsculas
    headers: dict[str, str] = field(default_factory=dict)


class DownloadCancelled(Exception):
    pass


def file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


class DownloadJob:
    """Descarga uno o más archivos en un hilo. Estados: downloading, paused, finishing,
    done, error, cancelled."""

    def __init__(
        self,
        name: str,
        items: list[DownloadItem],
        limit_kbps: int | None = None,
        on_done: Callable[["DownloadJob"], None] | None = None,
        opener: Callable[[urllib.request.Request, float], object] | None = None,
    ) -> None:
        self.name = name
        self.items = items
        self.on_done = on_done
        self._opener = opener or (lambda request, timeout: urllib.request.urlopen(request, timeout=timeout))
        self._lock = threading.Lock()
        self._resume = threading.Event()
        self._resume.set()
        self._cancel = threading.Event()
        self._limit = limit_kbps if limit_kbps and limit_kbps > 0 else None
        self.state = "downloading"
        self.message: str | None = None
        self.downloaded = 0
        self.total = sum(i.size or 0 for i in items) or None
        self._speed = 0.0
        self._samples: list[tuple[float, int]] = []
        self._thread = threading.Thread(target=self._run, name=f"descarga-{name}", daemon=True)

    # --- control ---

    def start(self) -> "DownloadJob":
        self._thread.start()
        return self

    def pause(self) -> None:
        with self._lock:
            if self.state == "downloading":
                self.state = "paused"
                self._resume.clear()

    def resume(self) -> None:
        with self._lock:
            if self.state == "paused":
                self.state = "downloading"
                self._resume.set()

    def cancel(self) -> None:
        with self._lock:
            if self.state in ("downloading", "paused"):
                self._cancel.set()
                self._resume.set()

    def set_limit(self, kbps: int | None) -> None:
        with self._lock:
            self._limit = kbps if kbps and kbps > 0 else None

    def wait(self, timeout: float | None = None) -> None:
        self._thread.join(timeout)

    @property
    def active(self) -> bool:
        return self.state in ("downloading", "paused", "finishing")

    def snapshot(self) -> dict:
        with self._lock:
            speed = self._speed if self.state == "downloading" else 0.0
            remaining = (self.total - self.downloaded) if self.total else None
            return {
                "name": self.name,
                "state": self.state,
                "message": self.message,
                "downloaded": self.downloaded,
                "total": self.total,
                "speed": round(speed),
                "eta": round(remaining / speed) if remaining and speed > 1 else None,
                "limit_kbps": self._limit,
            }

    # --- descarga ---

    def _run(self) -> None:
        try:
            done_before = 0
            for item in self.items:
                self._download(item, done_before)
                done_before += item.size or (item.dest.stat().st_size if item.dest.exists() else 0)
            with self._lock:
                self.state = "finishing"
            if self.on_done:
                self.on_done(self)
            with self._lock:
                self.state = "done"
        except DownloadCancelled:
            for item in self.items:
                _remove(_partial(item.dest))
            with self._lock:
                self.state = "cancelled"
                self.message = "Descarga detenida."
        except Exception as exc:  # noqa: BLE001 - el error se informa en el estado
            with self._lock:
                self.state = "error"
                self.message = _friendly(exc)

    def _check(self) -> None:
        if self._cancel.is_set():
            raise DownloadCancelled()
        if not self._resume.is_set():
            self._resume.wait()
            if self._cancel.is_set():
                raise DownloadCancelled()

    def _download(self, item: DownloadItem, done_before: int) -> None:
        if item.dest.exists() and (item.size is None or item.dest.stat().st_size == item.size):
            if item.sha256 is None or file_sha256(item.dest) == item.sha256:
                self._set_progress(done_before + item.dest.stat().st_size)
                return
            _remove(item.dest)
        item.dest.parent.mkdir(parents=True, exist_ok=True)
        part = _partial(item.dest)

        while True:
            self._check()
            have = part.stat().st_size if part.exists() else 0
            if item.size is not None and have >= item.size:
                break
            headers = {"User-Agent": USER_AGENT, **item.headers}
            if have:
                headers["Range"] = f"bytes={have}-"
            request = urllib.request.Request(item.url, headers=headers)
            response = self._opener(request, TIMEOUT)
            try:
                status = getattr(response, "status", 200)
                if have and status != 206:
                    have = 0  # el servidor no acepta Range: se empieza de nuevo
                if item.size is None:
                    length = response.headers.get("Content-Length")
                    if length is not None:
                        item.size = have + int(length)
                        with self._lock:
                            self.total = (self.total or 0) + item.size
                paused = False
                with open(part, "ab" if have else "wb") as handle:
                    written = have
                    window_start, window_bytes = time.monotonic(), 0
                    while True:
                        if self._cancel.is_set():
                            raise DownloadCancelled()
                        if not self._resume.is_set():
                            paused = True  # se cierra la conexión y se retoma con Range
                            break
                        limit = self._limit
                        # Con límite bajo se leen pedazos chicos para respetarlo de cerca.
                        size = min(CHUNK, max(4096, limit * 1024 // 4)) if limit else CHUNK
                        chunk = response.read(size)
                        if not chunk:
                            break
                        handle.write(chunk)
                        written += len(chunk)
                        self._set_progress(done_before + written)
                        # Ventana de un segundo: el límite se puede cambiar en cualquier momento
                        # sin arrastrar lo descargado antes.
                        now = time.monotonic()
                        if now - window_start >= 1.0:
                            window_start, window_bytes = now, 0
                        window_bytes += len(chunk)
                        if limit:
                            expected = window_bytes / (limit * 1024)
                            elapsed = time.monotonic() - window_start
                            if expected > elapsed:
                                time.sleep(min(expected - elapsed, 1.0))
            finally:
                close = getattr(response, "close", None)
                if close:
                    close()
            if paused:
                continue
            break

        if item.size is not None and part.stat().st_size != item.size:
            raise OSError(f"La descarga quedó incompleta ({part.stat().st_size} de {item.size} bytes).")
        if item.sha256 is not None and file_sha256(part) != item.sha256:
            _remove(part)
            raise ValueError("El archivo descargado no coincide con el publicado (SHA-256). Se borró; probá de nuevo.")
        os.replace(part, item.dest)

    def _set_progress(self, value: int) -> None:
        now = time.monotonic()
        with self._lock:
            self.downloaded = value
            self._samples.append((now, value))
            self._samples = [s for s in self._samples if now - s[0] <= 3]
            first = self._samples[0]
            if now - first[0] > 0.2:
                self._speed = (value - first[1]) / (now - first[0])


def _partial(dest: Path) -> Path:
    return dest.with_name(dest.name + ".part")


def _remove(path: Path) -> None:
    try:
        path.unlink()
    except OSError:
        pass


def _friendly(exc: Exception) -> str:
    if isinstance(exc, urllib.error.HTTPError):
        return f"El servidor respondió con un error ({exc.code})."
    if isinstance(exc, (urllib.error.URLError, TimeoutError, ConnectionError)):
        return "Se cortó la conexión. Revisá internet y reanudá la descarga."
    return str(exc) or exc.__class__.__name__
