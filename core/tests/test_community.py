import gzip
import json
import os
import urllib.error
import urllib.parse

import pytest
from fastapi.testclient import TestClient

from aoetrainer_core import community
from aoetrainer_core.api import create_app

from .conftest import FIXTURES

HISTORY = json.loads((FIXTURES / "community_history.json").read_text(encoding="utf-8"))
VIPER = 24575205


class FakeServer:
    """Responde como la API comunitaria, sin red."""

    def __init__(self, replay: bytes):
        self.replay_gz = gzip.compress(replay)
        self.calls: list[str] = []

    def __call__(self, url: str, timeout: float) -> bytes:
        self.calls.append(url)
        parsed = urllib.parse.urlparse(url)
        params = {k: v[0] for k, v in urllib.parse.parse_qs(parsed.query).items()}
        if parsed.path.endswith("getRecentMatchHistory"):
            assert params["title"] == "age2"
            if "aliases" in params and json.loads(params["aliases"]) != ["TheViper"]:
                return json.dumps({"result": {"code": 0}, "matchHistoryStats": [], "profiles": []}).encode()
            return json.dumps(HISTORY).encode()
        if parsed.path.endswith("getReplayFiles"):
            match_id = json.loads(params["matchIDs"])[0]
            return json.dumps(
                {
                    "result": {"code": 0, "message": "SUCCESS"},
                    "replayFiles": [
                        {"profile_id": 1, "matchhistory_id": match_id, "url": "https://blob/otro.gz", "size": 999999, "datatype": 0},
                        {"profile_id": VIPER, "matchhistory_id": match_id, "url": "https://blob/propio.gz", "size": 10, "datatype": 0},
                        {"profile_id": 2, "matchhistory_id": match_id, "url": "https://blob/roto", "size": -1, "datatype": 0},
                    ],
                }
            ).encode()
        if parsed.netloc == "blob":
            return self.replay_gz
        raise AssertionError(f"URL inesperada: {url}")


@pytest.fixture()
def server(monkeypatch, tmp_path, current_replay):
    fake = FakeServer(current_replay.read_bytes())
    monkeypatch.setattr(community, "http_get", fake)
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    return fake


def test_find_players_by_exact_name(server):
    players = community.find_players("TheViper")
    ids = {p["profile_id"] for p in players}
    assert {VIPER, 1346485} <= ids
    viper = next(p for p in players if p["profile_id"] == VIPER)
    assert viper["name"] == "TheViper"
    assert viper["platform"] == "Steam"
    assert viper["recent_matches"] == 3
    assert viper["last_played_at"].startswith("2026-12-04")
    # Ordenados por actividad reciente.
    assert players[0]["profile_id"] == VIPER


def test_find_players_unknown_name(server):
    assert community.find_players("NadieSeLlamaAsi") == []
    assert community.find_players("   ") == []


def test_find_players_by_profile_id(server):
    players = community.find_players(str(VIPER))
    assert [p["profile_id"] for p in players] == [VIPER]
    assert "profile_ids" in server.calls[-1]


def test_player_matches(server):
    matches = community.player_matches(VIPER)
    assert [m["match_id"] for m in matches] == [525499540, 525435966, 525020314]
    first = matches[0]
    assert first["map"] == "Arabian Desert"
    assert first["format"] == "1v1"
    assert first["automatch"] is True
    assert first["replay_available"] is True
    viper = next(p for p in first["players"] if p["profile_id"] == VIPER)
    assert viper["won"] is False
    assert (viper["rating_before"], viper["rating_after"]) == (996, 982)


def test_download_prefers_own_point_of_view_and_caches(server, current_replay, tmp_path):
    data = community.download_replay(525499540, VIPER)
    assert data == current_replay.read_bytes()
    assert server.calls[-1] == "https://blob/propio.gz"
    cached = tmp_path / "AOETRAINER" / "replays" / f"525499540_{VIPER}.aoe2record"
    assert cached.read_bytes() == data
    calls = len(server.calls)
    assert community.download_replay(525499540, VIPER) == data
    assert len(server.calls) == calls  # segunda vez, sin red


def test_download_falls_back_to_largest_file(server):
    community.download_replay(525499540, 777)
    assert server.calls[-1] == "https://blob/otro.gz"


def test_no_replay_available(monkeypatch):
    def fake(url, timeout):
        return json.dumps({"result": {"code": 0}, "replayFiles": []}).encode()

    monkeypatch.setattr(community, "http_get", fake)
    with pytest.raises(community.ReplayNotAvailableError):
        community.download_replay(1, None)


def test_network_errors_become_community_errors(monkeypatch):
    def offline(url, timeout):
        raise urllib.error.URLError("sin red")

    monkeypatch.setattr(community, "http_get", offline)
    with pytest.raises(community.CommunityError, match="conexión"):
        community.find_players("TheViper")


def test_api_error_code(monkeypatch):
    monkeypatch.setattr(
        community, "http_get", lambda url, timeout: b'{"result": {"code": 5, "message": "FAIL"}}'
    )
    with pytest.raises(community.CommunityError, match="FAIL"):
        community.player_matches(VIPER)


def test_http_endpoints(server):
    client = TestClient(create_app())
    response = client.get("/community/players", params={"name": "TheViper"})
    assert response.status_code == 200
    assert any(p["profile_id"] == VIPER for p in response.json()["players"])

    response = client.get(f"/community/players/{VIPER}/matches")
    assert response.status_code == 200
    assert len(response.json()["matches"]) == 3

    response = client.post("/community/matches/525499540/analyze", params={"profile_id": VIPER})
    assert response.status_code == 200
    assert response.json()["match"]["save_version"] == pytest.approx(68.9)


def test_http_endpoint_reports_upstream_failure(monkeypatch):
    def offline(url, timeout):
        raise urllib.error.URLError("sin red")

    monkeypatch.setattr(community, "http_get", offline)
    client = TestClient(create_app())
    response = client.get("/community/players", params={"name": "TheViper"})
    assert response.status_code == 502
    assert "conexión" in response.json()["detail"]


@pytest.mark.network
@pytest.mark.skipif(not os.environ.get("AOETRAINER_NETWORK_TESTS"), reason="Requiere red")
def test_real_api_search_and_download(tmp_path, monkeypatch):
    """Contra el servidor real: busca a un jugador conocido y analiza su última replay."""
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    players = community.find_players("TheViper")
    assert players, "La API no devolvió perfiles"
    for player in players:
        matches = [m for m in community.player_matches(player["profile_id"]) if m["replay_available"]]
        if matches:
            break
    else:
        pytest.skip("Ningún perfil tiene replays disponibles ahora")
    from aoetrainer_core.analysis import analyze_bytes

    report = analyze_bytes(community.download_replay(matches[0]["match_id"], player["profile_id"]))
    assert len(report["players"]) >= 2
