"""Prueba de humo del núcleo empaquetado.

    python scripts/smoke_sidecar.py <ruta-al-ejecutable> <ruta-a-una-replay>

Comprueba que el ejecutable arranca, responde /health, analiza una replay real
y se cierra solo cuando termina su proceso padre.
"""

from __future__ import annotations

import json
import re
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request


def free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def request(url: str, data: bytes | None = None, timeout: float = 30) -> dict:
    req = urllib.request.Request(url, data=data, method="POST" if data is not None else "GET")
    if data is not None:
        req.add_header("Content-Type", "application/octet-stream")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as response:
            return json.loads(response.read())
    except urllib.error.HTTPError as exc:
        raise SystemExit(f"FALLO: {url} respondió {exc.code}: {exc.read().decode(errors='replace')}")


def wait_for_health(base: str, timeout: float) -> dict:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            return request(f"{base}/health", timeout=2)
        except OSError:
            time.sleep(0.5)
    raise SystemExit("FALLO: el núcleo no respondió a /health")


def main() -> None:
    binary, replay = sys.argv[1], sys.argv[2]
    parent = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(600)"])
    port = free_port()
    base = f"http://127.0.0.1:{port}"
    core = subprocess.Popen([binary, "--port", str(port), "--parent-pid", str(parent.pid)])
    try:
        health = wait_for_health(base, timeout=60)
        assert health["status"] == "ok", health
        print("OK /health", health)

        with open(replay, "rb") as handle:
            report = request(f"{base}/analyze", data=handle.read(), timeout=120)
        assert report["schema_version"] == 2, report.keys()
        assert len(report["players"]) >= 2, report["players"]
        assert all("production" in p and "buildings" in p for p in report["players"]), report["players"][0].keys()
        # El catálogo del árbol tiene que viajar en el ejecutable: sin él, las observaciones
        # nombran "Unidad 38" en vez de la unidad.
        unnamed = [i["text"] for i in report["insights"] if re.search(r"(Unidad|Edificio|Tecnología) \d+", i["text"])]
        assert not unnamed, unnamed
        print("OK /analyze", report["match"]["map"], [p["civilization"] for p in report["players"]])

        # Lectura de la pantalla: en CI no hay juego, pero la captura tiene que funcionar
        # (si falta un módulo de mss en el ejecutable, el estado es "unavailable").
        request(f"{base}/hud")
        time.sleep(2)
        hud = request(f"{base}/hud")
        assert "No module named" not in (hud["message"] or ""), hud
        if sys.platform == "win32":
            assert hud["status"] != "unavailable", hud
        print("OK /hud", hud["status"], hud["screen"], hud["message"])

        # Coach con IA: los datos empaquetados (Modelfile, conocimiento y referencias PRO).
        coach = request(f"{base}/coach/status", timeout=60)
        assert coach["model"]["base"].startswith("qwen3:"), coach["model"]
        assert coach["knowledge"]["sections"] > 50, coach["knowledge"]
        assert coach["knowledge"]["pro_rows"] > 0, coach["knowledge"]
        print("OK /coach/status", coach["model"]["base"], coach["knowledge"], "Ollama:", coach["ollama"]["running"])

        parent.kill()
        parent.wait()
        code = core.wait(timeout=30)
        print("OK el núcleo se cerró al terminar el proceso padre, código", code)
    finally:
        for process in (core, parent):
            if process.poll() is None:
                process.kill()


if __name__ == "__main__":
    main()
