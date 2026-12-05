import pytest
from fastapi.testclient import TestClient

from aoetrainer_core import __version__, api
from aoetrainer_core.api import create_app


@pytest.fixture()
def client():
    return TestClient(create_app())


def test_health(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "version": __version__}


def test_analyze_replay(client, complete_replay):
    response = client.post(
        "/analyze",
        content=complete_replay.read_bytes(),
        headers={"Content-Type": "application/octet-stream"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["match"]["map"] == "Arena"
    assert len(body["players"]) == 2


def test_analyze_invalid_file(client):
    response = client.post("/analyze", content=b"no es una replay")
    assert response.status_code == 422
    assert response.json()["detail"].startswith("El archivo no es una replay válida")


def test_analyze_empty_body(client):
    response = client.post("/analyze", content=b"")
    assert response.status_code == 422


def test_rejects_oversized_body(client, monkeypatch):
    monkeypatch.setattr(api, "MAX_REPLAY_BYTES", 10)
    response = client.post("/analyze", content=b"x" * 11)
    assert response.status_code == 413


@pytest.mark.parametrize("origin", ["http://tauri.localhost", "http://localhost:5173"])
def test_cors_allows_app_origins(client, origin):
    response = client.options(
        "/analyze",
        headers={"Origin": origin, "Access-Control-Request-Method": "POST"},
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == origin


def test_cors_rejects_other_origins(client):
    response = client.get("/health", headers={"Origin": "https://example.com"})
    assert "access-control-allow-origin" not in response.headers
