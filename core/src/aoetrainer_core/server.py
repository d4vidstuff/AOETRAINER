"""Punto de entrada del núcleo como proceso auxiliar (sidecar) de la app de escritorio.

La app de Tauri elige un puerto libre y lanza:

    aoetrainer-core --port 51234 --parent-pid 4321

Si el proceso padre termina, el núcleo se cierra solo, para no quedar huérfano.
"""

from __future__ import annotations

import argparse
import os
import sys
import threading
import time
from pathlib import Path

PARENT_POLL_SECONDS = 2.0


def log_dir() -> Path:
    base = os.environ.get("LOCALAPPDATA") or os.path.join(Path.home(), ".local", "state")
    return Path(base) / "AOETRAINER" / "logs"


def ensure_std_streams() -> None:
    """En un ejecutable sin consola, sys.stdout y sys.stderr valen None.

    uvicorn y logging fallan al escribir en None, así que se redirigen a un archivo.
    """
    if sys.stdout is not None and sys.stderr is not None:
        return
    try:
        directory = log_dir()
        directory.mkdir(parents=True, exist_ok=True)
        stream = open(directory / "core.log", "a", encoding="utf-8", buffering=1)
    except OSError:
        stream = open(os.devnull, "w", encoding="utf-8")
    if sys.stdout is None:
        sys.stdout = stream
    if sys.stderr is None:
        sys.stderr = stream


def process_alive(pid: int) -> bool:
    if pid <= 0:
        return False
    if sys.platform == "win32":
        import ctypes
        from ctypes import wintypes

        process_query_limited_information = 0x1000
        still_active = 259
        kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel32.OpenProcess.restype = wintypes.HANDLE
        kernel32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
        kernel32.GetExitCodeProcess.argtypes = [wintypes.HANDLE, ctypes.POINTER(wintypes.DWORD)]
        kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
        handle = kernel32.OpenProcess(process_query_limited_information, False, pid)
        if not handle:
            return False
        try:
            code = wintypes.DWORD()
            if not kernel32.GetExitCodeProcess(handle, ctypes.byref(code)):
                return False
            return code.value == still_active
        finally:
            kernel32.CloseHandle(handle)
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


def watch_parent(pid: int, on_exit) -> threading.Thread:
    def loop() -> None:
        while process_alive(pid):
            time.sleep(PARENT_POLL_SECONDS)
        on_exit()

    thread = threading.Thread(target=loop, name="parent-watchdog", daemon=True)
    thread.start()
    return thread


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="aoetrainer-core")
    parser.add_argument("--port", type=int, default=8765, help="Puerto local (127.0.0.1)")
    parser.add_argument(
        "--parent-pid",
        type=int,
        default=None,
        help="Cerrar el núcleo cuando termine este proceso",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> None:
    ensure_std_streams()
    args = parse_args(argv)

    import uvicorn

    from .api import create_app

    config = uvicorn.Config(
        create_app(),
        host="127.0.0.1",
        port=args.port,
        loop="asyncio",
        http="h11",
        ws="none",
        lifespan="off",
        log_config=None,
        use_colors=False,
        access_log=False,
    )
    server = uvicorn.Server(config)
    if args.parent_pid:

        def stop() -> None:
            server.should_exit = True

        watch_parent(args.parent_pid, stop)
    server.run()


if __name__ == "__main__":
    main()
