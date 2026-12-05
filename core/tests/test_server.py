import json
import os
import socket
import subprocess
import sys
import time
import urllib.request

import pytest

from aoetrainer_core import server


def free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def wait_for_health(port: int, timeout: float = 20.0) -> dict:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=1) as response:
                return json.loads(response.read())
        except OSError:
            time.sleep(0.2)
    raise TimeoutError("El núcleo no respondió a tiempo")


def test_parse_args_defaults():
    args = server.parse_args([])
    assert args.port == 8765 and args.parent_pid is None
    args = server.parse_args(["--port", "1234", "--parent-pid", "99"])
    assert args.port == 1234 and args.parent_pid == 99


def test_process_alive():
    assert server.process_alive(os.getpid())
    assert not server.process_alive(0)
    child = subprocess.Popen([sys.executable, "-c", "pass"])
    child.wait()
    assert not server.process_alive(child.pid)


def test_ensure_std_streams_redirects_none(monkeypatch, tmp_path):
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    monkeypatch.setattr(sys, "stdout", None)
    monkeypatch.setattr(sys, "stderr", None)
    server.ensure_std_streams()
    assert sys.stdout is not None and sys.stderr is not None
    print("prueba de log")
    sys.stdout.flush()
    log = tmp_path / "AOETRAINER" / "logs" / "core.log"
    assert "prueba de log" in log.read_text(encoding="utf-8")
    sys.stdout.close()


def test_server_exits_when_parent_dies():
    parent = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(4)"])
    port = free_port()
    core = subprocess.Popen(
        [sys.executable, "-m", "aoetrainer_core", "--port", str(port), "--parent-pid", str(parent.pid)]
    )
    try:
        assert wait_for_health(port)["status"] == "ok"
        parent.wait(timeout=10)
        assert core.wait(timeout=15) == 0
    finally:
        for process in (core, parent):
            if process.poll() is None:
                process.kill()


@pytest.mark.skipif(sys.platform != "win32", reason="Solo Windows")
def test_process_alive_windows_invalid_pid():
    assert not server.process_alive(2**31 - 1)
