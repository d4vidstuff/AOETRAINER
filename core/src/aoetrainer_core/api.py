"""API HTTP local del núcleo. Solo escucha en 127.0.0.1."""

from __future__ import annotations

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from starlette.concurrency import run_in_threadpool

from . import __version__, community
from .analysis import ReplayError, UnsupportedReplayError, analyze_bytes

# Las replays de Age of Empires II DE suelen pesar entre 1 y 10 MB.
MAX_REPLAY_BYTES = 64 * 1024 * 1024

# Orígenes de la interfaz: Tauri en Windows y el servidor de desarrollo de Vite.
ALLOWED_ORIGINS = [
    "http://tauri.localhost",
    "https://tauri.localhost",
    "tauri://localhost",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]


def create_app() -> FastAPI:
    app = FastAPI(title="AOETRAINER core", version=__version__)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=ALLOWED_ORIGINS,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type"],
    )

    @app.get("/health")
    def health() -> dict:
        return {"status": "ok", "version": __version__}

    @app.post("/analyze")
    async def analyze(request: Request) -> dict:
        declared = request.headers.get("content-length")
        if declared and declared.isdigit() and int(declared) > MAX_REPLAY_BYTES:
            raise HTTPException(status_code=413, detail="El archivo es demasiado grande para ser una replay.")
        data = await request.body()
        if len(data) > MAX_REPLAY_BYTES:
            raise HTTPException(status_code=413, detail="El archivo es demasiado grande para ser una replay.")
        try:
            return await run_in_threadpool(analyze_bytes, data)
        except UnsupportedReplayError as exc:
            raise HTTPException(status_code=415, detail=str(exc)) from exc
        except ReplayError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

    @app.get("/community/players")
    async def search_players(name: str = Query(..., min_length=1, max_length=64)) -> dict:
        try:
            players = await run_in_threadpool(community.find_players, name)
        except community.CommunityError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc
        return {"players": players}

    @app.get("/community/players/{profile_id}/matches")
    async def player_matches(profile_id: int) -> dict:
        try:
            matches = await run_in_threadpool(community.player_matches, profile_id)
        except community.CommunityError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc
        return {"matches": matches}

    @app.post("/community/matches/{match_id}/analyze")
    async def analyze_match(match_id: int, profile_id: int | None = None) -> dict:
        try:
            data = await run_in_threadpool(community.download_replay, match_id, profile_id)
        except community.ReplayNotAvailableError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except community.CommunityError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc
        try:
            return await run_in_threadpool(analyze_bytes, data)
        except UnsupportedReplayError as exc:
            raise HTTPException(status_code=415, detail=str(exc)) from exc
        except ReplayError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

    return app
