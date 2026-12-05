"""Coach con IA: descargas, VRAM, Ollama, conocimiento, replays, chat, PRO y búsqueda."""

from __future__ import annotations

import hashlib
import http.server
import json
import threading
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from aoetrainer_core import coach as coach_mod
from aoetrainer_core import companion, gpu, knowledge, library, llm, pros
from aoetrainer_core.analysis import analyze_file
from aoetrainer_core.api import create_app
from aoetrainer_core.compare import compare_report, load_pro_rows
from aoetrainer_core.downloads import DownloadItem, DownloadJob

FIXTURES = Path(__file__).parent / "fixtures"
REPLAY = FIXTURES / "de-68.9.aoe2record"


@pytest.fixture(scope="module")
def report():
    return analyze_file(str(REPLAY))


# --- Servidor HTTP local con Range, para probar descargas sin internet ---

PAYLOAD = bytes(range(256)) * 4096  # 1 MiB


class RangeHandler(http.server.BaseHTTPRequestHandler):
    delay = 0.0

    def do_GET(self):  # noqa: N802
        if self.path.startswith("/missing"):
            self.send_response(404)
            self.end_headers()
            return
        data = PAYLOAD
        start = 0
        header = self.headers.get("Range")
        if header:
            start = int(header.split("=")[1].split("-")[0])
            self.send_response(206)
            self.send_header("Content-Range", f"bytes {start}-{len(data) - 1}/{len(data)}")
        else:
            self.send_response(200)
        self.send_header("Content-Length", str(len(data) - start))
        self.end_headers()
        try:
            for i in range(start, len(data), 32 * 1024):
                self.wfile.write(data[i : i + 32 * 1024])
                if self.delay:
                    time.sleep(self.delay)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def log_message(self, *args):
        pass


@pytest.fixture
def server():
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), RangeHandler)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    yield f"http://127.0.0.1:{httpd.server_address[1]}"
    RangeHandler.delay = 0.0
    httpd.shutdown()


SHA = hashlib.sha256(PAYLOAD).hexdigest()


def wait_state(job: DownloadJob, states: set[str], timeout: float = 15) -> None:
    deadline = time.monotonic() + timeout
    while job.state not in states and time.monotonic() < deadline:
        time.sleep(0.02)
    assert job.state in states, job.snapshot()


def test_download_verifies_and_calls_on_done(server, tmp_path):
    called = []
    dest = tmp_path / "a.bin"
    job = DownloadJob("x", [DownloadItem(f"{server}/a", dest, len(PAYLOAD), SHA)], on_done=lambda j: called.append(True)).start()
    job.wait(15)
    assert job.state == "done"
    assert dest.read_bytes() == PAYLOAD and called == [True]
    assert job.snapshot()["downloaded"] == len(PAYLOAD)
    # Ya descargado y verificado: no se vuelve a bajar.
    again = DownloadJob("x", [DownloadItem(f"{server}/missing", dest, len(PAYLOAD), SHA)]).start()
    again.wait(5)
    assert again.state == "done"


def test_download_pause_resume_and_limit(server, tmp_path):
    RangeHandler.delay = 0.01
    dest = tmp_path / "b.bin"
    job = DownloadJob("x", [DownloadItem(f"{server}/b", dest, len(PAYLOAD), SHA)], limit_kbps=2048).start()
    time.sleep(0.15)
    job.pause()
    wait_state(job, {"paused"})
    time.sleep(0.3)
    paused_at = job.snapshot()["downloaded"]
    time.sleep(0.3)
    assert job.snapshot()["downloaded"] == paused_at  # no avanza en pausa
    assert 0 < paused_at < len(PAYLOAD)
    job.set_limit(None)
    job.resume()
    job.wait(15)
    assert job.state == "done"
    assert dest.read_bytes() == PAYLOAD


def test_download_speed_limit_is_respected(server, tmp_path):
    dest = tmp_path / "c.bin"
    start = time.monotonic()
    job = DownloadJob("x", [DownloadItem(f"{server}/c", dest, len(PAYLOAD), SHA)], limit_kbps=512).start()
    job.wait(15)
    elapsed = time.monotonic() - start
    assert job.state == "done"
    assert elapsed >= 1.6  # 1 MiB a 512 KB/s tarda unos 2 s


def test_speed_limit_set_in_the_middle_does_not_stall(server, tmp_path):
    big = DownloadItem(f"{server}/h", tmp_path / "h.bin", len(PAYLOAD), SHA)
    job = DownloadJob("x", [big]).start()
    # Sin límite el archivo baja enseguida; se pone un límite alto a mitad de camino.
    RangeHandler.delay = 0.005
    time.sleep(0.1)
    job.set_limit(100_000)
    start = time.monotonic()
    job.wait(10)
    assert job.state == "done"
    assert time.monotonic() - start < 3


def test_download_cancel_removes_partial(server, tmp_path):
    RangeHandler.delay = 0.02
    dest = tmp_path / "d.bin"
    job = DownloadJob("x", [DownloadItem(f"{server}/d", dest, len(PAYLOAD), SHA)]).start()
    time.sleep(0.1)
    job.cancel()
    job.wait(10)
    assert job.state == "cancelled"
    assert not dest.exists() and not (tmp_path / "d.bin.part").exists()


def test_download_rejects_wrong_hash_and_http_errors(server, tmp_path):
    bad = DownloadJob("x", [DownloadItem(f"{server}/e", tmp_path / "e.bin", len(PAYLOAD), "0" * 64)]).start()
    bad.wait(10)
    assert bad.state == "error" and "SHA-256" in bad.message
    assert not (tmp_path / "e.bin").exists()
    missing = DownloadJob("x", [DownloadItem(f"{server}/missing", tmp_path / "f.bin")]).start()
    missing.wait(10)
    assert missing.state == "error" and "404" in missing.message


def test_download_resumes_from_partial_file(server, tmp_path):
    dest = tmp_path / "g.bin"
    (tmp_path / "g.bin.part").write_bytes(PAYLOAD[:300_000])
    job = DownloadJob("x", [DownloadItem(f"{server}/g", dest, len(PAYLOAD), SHA)]).start()
    job.wait(10)
    assert job.state == "done" and dest.read_bytes() == PAYLOAD


# --- VRAM ---


def test_vram_requirement():
    assert gpu.vram_report([gpu.Gpu("RTX 3060", 12 * gpu.GIB)])["enough"] is True
    assert gpu.vram_report([gpu.Gpu("RTX 3070", int(7.98 * gpu.GIB))])["enough"] is True  # informa un poco menos
    assert gpu.vram_report([gpu.Gpu("GTX 1650", 4 * gpu.GIB)])["enough"] is False
    none = gpu.vram_report([])
    assert none["enough"] is False and none["best"] is None
    assert gpu.parse_nvidia_smi("NVIDIA GeForce RTX 4070, 12282\n") == [gpu.Gpu("NVIDIA GeForce RTX 4070", 12282 * 1024 * 1024)]
    assert gpu._to_int((8 * gpu.GIB).to_bytes(8, "little")) == 8 * gpu.GIB


# --- Modelfile y Ollama ---


def test_bundled_modelfile_is_the_coach():
    modelfile = llm.read_modelfile()
    assert modelfile["base"] == "qwen3:4b-instruct-2507-q4_K_M"
    assert modelfile["parameters"] == {"temperature": 0.3, "top_p": 0.9, "top_k": 20, "num_ctx": 8192, "repeat_penalty": 1.05}
    assert modelfile["system"].startswith('Sos "AoE2 Coach"')
    assert llm.split_model("qwen3:4b-instruct-2507-q4_K_M") == ("library", "qwen3", "4b-instruct-2507-q4_K_M")
    assert llm.split_model("user/model") == ("user", "model", "latest")


def test_model_download_writes_blobs_and_manifest(server, tmp_path, monkeypatch):
    monkeypatch.setenv("OLLAMA_MODELS", str(tmp_path / "models"))
    monkeypatch.setattr(llm, "REGISTRY", server)
    manifest = {
        "config": {"digest": f"sha256:{SHA}", "size": len(PAYLOAD)},
        "layers": [{"digest": f"sha256:{SHA}", "size": len(PAYLOAD), "mediaType": "application/vnd.ollama.image.model"}],
    }
    calls = []
    job = llm.model_download("qwen3:tiny", None, lambda j: calls.append(True), fetch=lambda url, headers=None: manifest).start()
    job.wait(20)
    assert job.state == "done", job.snapshot()
    assert (tmp_path / "models" / "blobs" / f"sha256-{SHA}").read_bytes() == PAYLOAD
    saved = tmp_path / "models" / "manifests" / "registry.ollama.ai" / "library" / "qwen3" / "tiny"
    assert json.loads(saved.read_text()) == manifest and calls == [True]


def test_model_download_rejects_strange_digests(tmp_path, monkeypatch):
    monkeypatch.setenv("OLLAMA_MODELS", str(tmp_path))
    manifest = {"config": {"digest": "sha256:../../evil", "size": 1}, "layers": []}
    with pytest.raises(llm.LlmError):
        llm.model_download("qwen3:x", None, lambda j: None, fetch=lambda url, headers=None: manifest)


def test_installer_download_uses_the_release_digest(tmp_path, monkeypatch):
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    release = {"assets": [{"name": "OllamaSetup.exe", "size": 10, "browser_download_url": "https://x/OllamaSetup.exe", "digest": "sha256:" + "a" * 64}]}
    job = llm.installer_download(256, lambda j: None, fetch=lambda url, headers=None: release)
    assert job.items[0].sha256 == "a" * 64 and job.items[0].size == 10
    assert job.snapshot()["limit_kbps"] == 256
    with pytest.raises(llm.LlmError):
        llm.installer_download(None, lambda j: None, fetch=lambda url, headers=None: {"assets": []})


def test_model_download_requires_vram():
    service = llm.CoachService(vram=lambda: {"enough": False})
    with pytest.raises(llm.LlmError, match="VRAM"):
        service.download_model(None)


def test_ollama_url_from_environment(monkeypatch):
    monkeypatch.delenv("OLLAMA_HOST", raising=False)
    assert llm.ollama_url() == "http://127.0.0.1:11434"
    monkeypatch.setenv("OLLAMA_HOST", "0.0.0.0:11500")
    assert llm.ollama_url() == "http://127.0.0.1:11500"
    assert llm.has_model(["aoe2-coach:latest"], "aoe2-coach")
    assert not llm.has_model(["qwen3:4b"], "aoe2-coach")


# --- Conocimiento y comparación ---


def test_knowledge_retrieval_finds_civs_and_pros():
    sections = knowledge.load_sections()
    titles = [s.title for s in knowledge.retrieve("¿Qué bonus tienen los francos?", sections)]
    assert titles[0].startswith("Francos")
    pro = [s.title for s in knowledge.retrieve("comparame con los pros en feudal", sections)]
    assert any("Referencias PRO" in t for t in pro)
    assert knowledge.retrieve("hola", sections) == []


def test_user_knowledge_replaces_bundled_file(tmp_path):
    user = tmp_path / "k"
    user.mkdir()
    (user / "pros.md").write_text("## Mis pros [pros]\nnuevo", encoding="utf-8")
    files = knowledge.knowledge_files(user=user)
    assert user / "pros.md" in files
    assert sum(1 for f in files if f.name == "pros.md") == 1


def test_compare_with_bundled_pro_rows(report):
    rows = load_pro_rows()
    assert len(rows) >= 40
    text = compare_report(report, rows)
    assert "COMPARACIÓN CON PROS" in text
    assert "Llegada a Feudal (edad alcanzada): jugador 10:42 | pros mediana" in text
    assert "QUÉ MIDE CADA COSA" in text


# --- Biblioteca de replays ---


def test_library_scans_sources_and_caches(tmp_path, report):
    game = tmp_path / "game"
    pro = tmp_path / "pro"
    game.mkdir()
    pro.mkdir()
    (game / "mia.aoe2record").write_bytes(b"x")
    (pro / "pro.aoe2record").write_bytes(b"y")
    (pro / "rota.aoe2record").write_bytes(b"z")
    calls = []

    def analyze(path):
        calls.append(path)
        if "rota" in path:
            from aoetrainer_core.analysis import ReplayError

            raise ReplayError("rota")
        return report

    lib = library.Library(folders=lambda: {"game": [game], "trainer": [], "pro": [pro]}, cache=tmp_path / "cache", analyze=analyze)
    lib.refresh()
    lib.wait(10)
    status = lib.status()
    assert status["counts"] == {"game": 1, "trainer": 0, "pro": 1} and status["errors"] == 1
    item = lib.summaries("game")[0]
    assert item["player"] == "TheViper" and item["metrics"]["feudal"] is not None
    assert lib.report(item["id"])["match"]["map"] == "Arena"
    # Segunda vez: sale de la caché, sin volver a analizar.
    again = library.Library(folders=lambda: {"game": [game], "trainer": [], "pro": [pro]}, cache=tmp_path / "cache", analyze=analyze)
    count = len(calls)
    again.refresh()
    again.wait(10)
    assert len(calls) == count + 1  # solo la rota se reintenta
    assert "TheViper" in library.describe(item)


def test_game_dirs_are_found(tmp_path):
    folder = tmp_path / "Games" / "Age of Empires 2 DE" / "2535465528469823" / "savegame"
    folder.mkdir(parents=True)
    assert library.game_dirs(tmp_path) == [folder]
    assert library.game_dirs(tmp_path / "nada") == []


# --- Contexto del chat ---


def summary(source, name, won=True, feudal=600.0):
    return {
        "id": name,
        "source": source,
        "file": f"{name}.aoe2record",
        "played_at": "2026-12-01T10:00:00+00:00",
        "map": "Arabia",
        "duration_s": 1500,
        "players": [
            {"name": name, "civilization": "Franks", "winner": won, "is_ai": False, "is_perspective": True},
            {"name": "IA", "civilization": "Britons", "winner": not won, "is_ai": True, "is_perspective": False},
        ],
        "player": name,
        "metrics": {"feudal": feudal, "castle": 1000.0, "imperial": None, "vils_before_feudal": 20, "vils_min10": 22},
        "eapm": 30,
        "won": won,
        "complete": True,
    }


def test_context_includes_own_games_pros_and_knowledge(report):
    sections = knowledge.load_sections()
    items = [summary("game", "nachito"), summary("game", "nachito", won=False, feudal=700.0), summary("pro", "Hera")]
    ctx = coach_mod.build_context("¿Cómo vengo en mis partidas? llego tarde a feudal", sections, items)
    assert "TUS ÚLTIMAS PARTIDAS (2" in ctx.text and "mediana de llegada a Feudal 10:50" in ctx.text
    assert "tus partidas" in ctx.sources
    pro = coach_mod.build_context("¿Qué hizo Hera?", sections, items)
    assert "PARTIDAS DE LOS PRO" in pro.text and "Hera" in pro.text
    chosen = coach_mod.build_context("¿Qué mejoro de esta partida?", sections, items, report=report, pro_rows=load_pro_rows())
    assert chosen.text.startswith("PARTIDA: Arena")
    assert len(chosen.text) <= coach_mod.MAX_CONTEXT


def test_messages_inject_context_only_in_the_last_question():
    ctx = coach_mod.Context("DATOS", ["x"])
    history = [{"role": "user", "content": f"p{i}"} if i % 2 == 0 else {"role": "assistant", "content": f"r{i}"} for i in range(9)]
    msgs = coach_mod.build_messages(history, ctx)
    assert len(msgs) == coach_mod.MAX_HISTORY
    assert msgs[-1]["content"] == "CONTEXTO:\nDATOS\n\nPREGUNTA:\np8"
    assert msgs[0]["content"] == "r3"
    with pytest.raises(ValueError):
        coach_mod.build_messages([{"role": "assistant", "content": "x"}], ctx)


# --- Referencias PRO ---


def test_pros_updater_writes_knowledge(tmp_path, monkeypatch, report):
    pros_list = [{"profile_id": 1, "name": "TheViper", "rank": 1, "rating": 3000}]
    match = {
        "match_id": 99,
        "map": "Arena",
        "players": [
            {"profile_id": 1, "name": "TheViper", "civ_name": "Lithuanians", "won": True},
            {"profile_id": 2, "name": "M@ltek", "civ_name": "Spanish", "won": False},
        ],
    }
    monkeypatch.setattr(companion, "recommended_pros", lambda board, limit: pros_list)
    monkeypatch.setattr(companion, "matches", lambda ids, board=None, page=1: [{**match, "match_id": 99 + i} for i in range(4)])
    updater = pros.ProsUpdater(fetch_replay=lambda m, p: b"replay", analyze=lambda data: report, base=tmp_path, pause=0)
    updater.start(top=1, per_player=4)
    updater.wait(20)
    state = updater.status()
    assert state["state"] == "done", state
    text = (tmp_path / "knowledge" / "pros.md").read_text(encoding="utf-8")
    assert "## Referencias PRO: tiempos de edad" in text and "Llegada a Feudal: mediana 10:42" in text
    rows = json.loads((tmp_path / "pros" / "resumen.json").read_text(encoding="utf-8"))
    assert len(rows) == 4 and rows[0]["civ_replay"] == "Lithuanians"


def test_pros_updater_needs_enough_matches(tmp_path, monkeypatch):
    monkeypatch.setattr(companion, "recommended_pros", lambda board, limit: [])
    updater = pros.ProsUpdater(base=tmp_path, pause=0)
    updater.start(1, 1)
    updater.wait(10)
    assert updater.status()["state"] == "error"
    assert not (tmp_path / "knowledge" / "pros.md").exists()


# --- Búsqueda (aoe2companion) ---


def fake_board(country=None):
    # 250 jugadores con ELO de 3000 a 1755, de 5 en 5.
    everyone = [{"profileId": i, "name": f"p{i}", "rank": i + 1, "rating": 3000 - 5 * i, "country": "ar", "active": True} for i in range(250)]
    return everyone


def test_players_in_elo_range(monkeypatch):
    companion.clear_cache()
    board = fake_board()
    calls = []

    def fake_get(url):
        calls.append(url)
        page = int(url.split("page=")[1].split("&")[0])
        return {"total": len(board), "players": board[(page - 1) * 100 : page * 100]}

    monkeypatch.setattr(companion, "http_get", fake_get)
    found = companion.players("rm_1v1", "ar", min_elo=2000, max_elo=2100, limit=50)
    assert [p["rating"] for p in found][:2] == [2100, 2095]
    assert all(2000 <= p["rating"] <= 2100 for p in found) and len(found) == 21
    assert "country=ar" in calls[0]
    with pytest.raises(companion.CompanionError):
        companion.players("otra")


def test_matches_are_simplified(monkeypatch):
    companion.clear_cache()
    raw = {
        "matches": [
            {
                "matchId": 1,
                "started": "2026-12-05T10:00:00Z",
                "finished": "2026-12-05T10:30:00Z",
                "leaderboardId": "rm_1v1",
                "mapName": "Arabia",
                "server": "brazilsouth",
                "teams": [{"players": [{"profileId": 7, "name": "a", "civ": "franks", "civName": "Franks", "rating": 1200, "won": True}]},
                          {"players": [{"profileId": 8, "name": "b", "civ": "aztecs", "civName": "Aztecs", "rating": 1100, "won": False}]}],
            },
            {"matchId": 2, "finished": None, "teams": []},
        ]
    }
    monkeypatch.setattr(companion, "http_get", lambda url: raw)
    found = companion.matches([7, 8])
    assert len(found) == 1 and found[0]["avg_rating"] == 1150 and found[0]["server"] == "brazilsouth"
    assert found[0]["players"][0]["civ"] == "franks"


# --- API ---


def test_chat_endpoint_streams_sources_and_tokens(monkeypatch, report, tmp_path):
    from aoetrainer_core import api as api_mod

    seen = {}

    def fake_stream(messages, model="aoe2-coach", opener=None, options=None, keep_alive=None):
        seen["messages"] = messages
        yield "Hacé "
        yield "casas."

    monkeypatch.setattr(api_mod, "chat_stream", fake_stream)
    lib = library.Library(folders=lambda: {}, cache=tmp_path)
    app = create_app(coach_service=llm.CoachService(vram=lambda: {"enough": True}), library=lib)
    client = TestClient(app)
    response = client.post("/coach/chat", json={"messages": [{"role": "user", "content": "¿Qué bonus tienen los francos?"}]})
    events = [json.loads(line) for line in response.text.splitlines()]
    assert events[0]["type"] == "sources" and any("Francos" in s for s in events[0]["sources"])
    assert "".join(e.get("text", "") for e in events) == "Hacé casas."
    assert events[-1] == {"type": "done"}
    assert seen["messages"][-1]["content"].startswith("CONTEXTO:")
    with_report = client.post("/coach/chat", json={"messages": [{"role": "user", "content": "¿Qué mejoro?"}], "report": report})
    assert "la partida elegida comparada con los PRO" in json.loads(with_report.text.splitlines()[0])["sources"]
    assert client.post("/coach/chat", json={"messages": [{"role": "assistant", "content": "x"}]}).status_code == 422


def test_chat_endpoint_reports_ollama_errors(monkeypatch, tmp_path):
    from aoetrainer_core import api as api_mod

    def broken(messages, model="aoe2-coach", opener=None, options=None, keep_alive=None):
        raise OSError("sin ollama")
        yield ""  # noqa: unreachable - generador

    monkeypatch.setattr(api_mod, "chat_stream", broken)
    client = TestClient(create_app(library=library.Library(folders=lambda: {}, cache=tmp_path)))
    events = [json.loads(line) for line in client.post("/coach/chat", json={"messages": [{"role": "user", "content": "hola"}]}).text.splitlines()]
    assert events[-1]["type"] == "error" and "Ollama" in events[-1]["message"]


def test_live_tip_uses_the_game_state(monkeypatch, tmp_path):
    from aoetrainer_core import api as api_mod
    from aoetrainer_core.live import QUESTION_OPTIONS, TIP_OPTIONS, describe_state

    seen = []

    def fake_stream(messages, model="aoe2-coach", opener=None, options=None, keep_alive=None):
        seen.append((messages, options, keep_alive))
        yield "Hacé una casa ya."

    monkeypatch.setattr(api_mod, "chat_stream", fake_stream)
    client = TestClient(create_app(library=library.Library(folders=lambda: {}, cache=tmp_path)))
    state = {
        "seconds": 330,
        "civ": "Francos",
        "age": "feudal",
        "step": "+3 al oro",
        "villagers": 18,
        "ideal_villagers": 21,
        "population": {"current": 23, "cap": 25},
        "resources": {"food": 120, "wood": 640, "gold": None, "stone": 200},
        "idle": 1,
        "tc_idle_seconds": 48,
        "alerts": ["Aldeano ocioso"],
    }
    events = [json.loads(line) for line in client.post("/coach/live", json={"state": state}).text.splitlines()]
    assert "".join(e.get("text", "") for e in events) == "Hacé una casa ya."
    messages, options, keep_alive = seen[-1]
    prompt = messages[-1]["content"]
    assert "Minuto de juego: 5:30" in prompt and "te faltan 3" in prompt and "madera 640" in prompt
    assert "oro" not in prompt.split("Recursos:")[1].split("\n")[0]  # lo que no se lee no se inventa
    assert "sin hacer aldeanos hace 48 segundos" in prompt
    assert "DATOS DE MI CIVILIZACIÓN (Francos" in prompt
    assert options == TIP_OPTIONS and keep_alive
    client.post("/coach/live", json={"state": state, "question": "¿Subo a Castillos?"})
    assert "PREGUNTA: ¿Subo a Castillos?" in seen[-1][0][-1]["content"] and seen[-1][1] == QUESTION_OPTIONS
    assert describe_state({}) == "Minuto de juego: desconocido"


def test_download_control_endpoints(tmp_path):
    service = llm.CoachService(vram=lambda: {"enough": False})
    client = TestClient(create_app(coach_service=service, library=library.Library(folders=lambda: {}, cache=tmp_path)))
    response = client.post("/coach/downloads/model", json={"limit_kbps": 500})
    assert response.status_code == 409 and "VRAM" in response.json()["detail"]
    assert client.post("/coach/downloads/model/pause", json={}).status_code == 404
    assert client.post("/coach/downloads/otro", json={}).status_code == 404
    assert client.get("/search/matches", params={"profile_ids": "1,x"}).status_code == 422
    status = client.get("/coach/status").json()
    assert status["model"]["base"] == "qwen3:4b-instruct-2507-q4_K_M" and "library" in status
