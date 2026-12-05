"""API HTTP local del núcleo. Solo escucha en 127.0.0.1."""

from __future__ import annotations

import json
from typing import Any, Iterator

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response, StreamingResponse
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from . import __version__, community, companion
from .analysis import ReplayError, UnsupportedReplayError, analyze_bytes
from .coach import build_context, build_messages
from .compare import load_pro_rows
from .hud_reader import HudService
from .knowledge import load_sections
from .library import Library
from .live import QUESTION_OPTIONS, TIP_OPTIONS, build_live_messages
from .llm import CoachService, LlmError, chat_stream
from .pros import ProsUpdater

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


class TeachRequest(BaseModel):
    label: str = Field("", max_length=1)


class LimitRequest(BaseModel):
    limit_kbps: int | None = Field(None, ge=0, le=1_000_000)


class ChatMessage(BaseModel):
    role: str = Field(pattern="^(user|assistant)$")
    content: str = Field(max_length=8000)


class LiveRequest(BaseModel):
    # Estado de la partida que arma el overlay (ver app/src/coach/live.ts).
    state: dict[str, Any]
    question: str | None = Field(None, max_length=500)
    history: list[ChatMessage] = Field(default_factory=list, max_length=8)


class ChatRequest(BaseModel):
    messages: list[ChatMessage] = Field(min_length=1, max_length=40)
    # Informe de la partida sobre la que se pregunta (por ejemplo, abierto en la app).
    report: dict[str, Any] | None = None
    replay_id: str | None = Field(None, max_length=64)


class ProsRequest(BaseModel):
    top: int = Field(10, ge=1, le=30)
    per_player: int = Field(5, ge=1, le=10)


def _stream(
    messages: list[dict[str, str]],
    sources: list[str],
    options: dict | None = None,
    keep_alive: str | None = None,
) -> Iterator[bytes]:
    """Respuesta del coach como eventos NDJSON: fuentes, pedazos de texto y fin (o error)."""
    yield (json.dumps({"type": "sources", "sources": sources}) + "\n").encode()
    try:
        for piece in chat_stream(messages, options=options, keep_alive=keep_alive):
            yield (json.dumps({"type": "token", "text": piece}) + "\n").encode()
        yield b'{"type": "done"}\n'
    except LlmError as exc:
        yield (json.dumps({"type": "error", "message": str(exc)}) + "\n").encode()
    except OSError:
        message = "No se pudo hablar con Ollama. Revisá que esté abierto y que el modelo esté instalado."
        yield (json.dumps({"type": "error", "message": message}) + "\n").encode()


def create_app(
    hud_service: HudService | None = None,
    coach_service: CoachService | None = None,
    library: Library | None = None,
    pros_updater: ProsUpdater | None = None,
) -> FastAPI:
    app = FastAPI(title="AOETRAINER core", version=__version__)
    hud = hud_service or HudService()
    coach = coach_service or CoachService()
    replays = library or Library()
    pros = pros_updater or ProsUpdater()
    app.add_middleware(
        CORSMiddleware,
        allow_origins=ALLOWED_ORIGINS,
        allow_methods=["GET", "POST", "DELETE"],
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

    # --- Lectura de la barra del juego (overlay) ---

    @app.get("/hud")
    def hud_state(speed: float | None = Query(None, ge=0.5, le=3.0)) -> dict:
        return hud.snapshot(speed)

    @app.get("/hud/strip.png")
    async def hud_strip() -> Response:
        data = await run_in_threadpool(hud.strip_png)
        if data is None:
            raise HTTPException(status_code=404, detail="Todavía no hay una captura.")
        return Response(data, media_type="image/png", headers={"Cache-Control": "no-store"})

    @app.post("/hud/sample")
    async def hud_sample() -> dict:
        path = await run_in_threadpool(hud.save_strip)
        if path is None:
            raise HTTPException(status_code=404, detail="Todavía no hay una captura de la partida.")
        return {"path": str(path)}

    @app.get("/hud/unknown")
    async def hud_unknown() -> dict:
        return await run_in_threadpool(hud.unknown_groups)

    @app.post("/hud/unknown/{group_id}")
    async def hud_teach(group_id: str, body: TeachRequest) -> dict:
        try:
            return await run_in_threadpool(hud.teach, group_id, body.label)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail="Ese grupo ya no está. Actualizá la lista.") from exc
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

    @app.delete("/hud/learned")
    async def hud_forget() -> dict:
        return await run_in_threadpool(hud.forget_learned)

    # --- Coach con IA (Ollama) ---

    @app.get("/coach/status")
    async def coach_status() -> dict:
        replays.refresh_if_stale(300)
        status = await run_in_threadpool(coach.status)
        status["library"] = replays.status()
        status["pros"] = pros.status()
        status["knowledge"] = {"sections": len(await run_in_threadpool(load_sections)), "pro_rows": len(load_pro_rows())}
        return status

    @app.post("/coach/ollama/start")
    async def coach_start_ollama() -> dict:
        if not await run_in_threadpool(coach.start_ollama):
            raise HTTPException(status_code=409, detail="No se pudo iniciar Ollama. ¿Está instalado?")
        return {"ok": True}

    @app.post("/coach/downloads/{name}")
    async def coach_download(name: str, body: LimitRequest) -> dict:
        try:
            if name == "installer":
                return await run_in_threadpool(coach.download_installer, body.limit_kbps)
            if name == "model":
                return await run_in_threadpool(coach.download_model, body.limit_kbps)
        except LlmError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        except (OSError, ValueError, KeyError) as exc:
            raise HTTPException(status_code=502, detail="No se pudo preparar la descarga. Revisá tu conexión.") from exc
        raise HTTPException(status_code=404, detail="Descarga desconocida.")

    @app.post("/coach/downloads/{name}/{action}")
    async def coach_download_control(name: str, action: str, body: LimitRequest) -> dict:
        try:
            return coach.control(name, action, body.limit_kbps)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail="No hay una descarga con ese nombre.") from exc
        except ValueError as exc:
            raise HTTPException(status_code=422, detail="Acción desconocida.") from exc

    @app.post("/coach/model/create")
    async def coach_create_model() -> dict:
        try:
            await run_in_threadpool(coach.create_from_existing_base)
        except LlmError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        except OSError as exc:
            raise HTTPException(status_code=502, detail="Ollama no pudo crear el modelo.") from exc
        return {"ok": True}

    @app.post("/coach/chat")
    def coach_chat(body: ChatRequest) -> StreamingResponse:
        replays.refresh_if_stale(60)
        report = body.report
        if report is None and body.replay_id:
            report = replays.report(body.replay_id)
        history = [m.model_dump() for m in body.messages]
        if history[-1]["role"] != "user":
            raise HTTPException(status_code=422, detail="La última entrada tiene que ser una pregunta.")
        try:
            context = build_context(history[-1]["content"], load_sections(), replays.summaries(), report, load_pro_rows())
        except (KeyError, TypeError) as exc:
            raise HTTPException(status_code=422, detail="El informe de la partida no tiene el formato esperado.") from exc
        messages = build_messages(history, context)

        return StreamingResponse(_stream(messages, context.sources), media_type="application/x-ndjson")

    @app.post("/coach/live")
    def coach_live(body: LiveRequest) -> StreamingResponse:
        messages = build_live_messages(
            body.state, body.question, load_sections(), [m.model_dump() for m in body.history]
        )
        options = QUESTION_OPTIONS if body.question else TIP_OPTIONS
        return StreamingResponse(_stream(messages, [], options, "30m"), media_type="application/x-ndjson")

    # --- Biblioteca de replays ---

    @app.get("/library")
    def library_list(source: str | None = Query(None, pattern="^(game|trainer|pro)$")) -> dict:
        replays.refresh_if_stale(60)
        return {"status": replays.status(), "items": replays.summaries(source)}

    @app.post("/library/refresh")
    def library_refresh() -> dict:
        replays.refresh()
        return replays.status()

    @app.get("/library/{replay_id}")
    def library_report(replay_id: str) -> dict:
        report = replays.report(replay_id)
        if report is None:
            raise HTTPException(status_code=404, detail="Esa replay no está analizada.")
        return report

    # --- Referencias PRO ---

    @app.get("/pros/status")
    def pros_status() -> dict:
        return pros.status()

    @app.post("/pros/update")
    def pros_update(body: ProsRequest) -> dict:
        try:
            return pros.start(body.top, body.per_player)
        except RuntimeError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc

    @app.post("/pros/cancel")
    def pros_cancel() -> dict:
        pros.cancel()
        return pros.status()

    # --- Búsqueda de partidas (aoe2companion) ---

    def companion_call(fn, *args, **kwargs):
        try:
            return fn(*args, **kwargs)
        except companion.CompanionError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc

    @app.get("/search/players")
    def search_players(
        leaderboard: str = Query("rm_1v1", pattern="^(rm_1v1|rm_team|ew_1v1|ew_team)$"),
        country: str | None = Query(None, pattern="^[a-z]{2}$"),
        min_elo: int | None = Query(None, ge=0, le=4000),
        max_elo: int | None = Query(None, ge=0, le=4000),
        limit: int = Query(20, ge=1, le=50),
    ) -> dict:
        return {"players": companion_call(companion.players, leaderboard, country, min_elo, max_elo, limit)}

    @app.get("/search/pros")
    def search_pros(
        leaderboard: str = Query("rm_1v1", pattern="^(rm_1v1|rm_team|ew_1v1|ew_team)$"),
        limit: int = Query(8, ge=1, le=30),
    ) -> dict:
        return {"players": companion_call(companion.recommended_pros, leaderboard, limit)}

    @app.get("/search/profiles")
    def search_profiles(name: str = Query(..., min_length=2, max_length=60)) -> dict:
        return {"profiles": companion_call(companion.search_profiles, name)}

    @app.get("/search/matches")
    def search_matches(
        profile_ids: str = Query(..., pattern=r"^\d+(,\d+){0,19}$"),
        leaderboard: str | None = Query(None, pattern="^(rm_1v1|rm_team|ew_1v1|ew_team)$"),
        page: int = Query(1, ge=1, le=20),
    ) -> dict:
        ids = [int(x) for x in profile_ids.split(",")]
        return {"matches": companion_call(companion.matches, ids, leaderboard, page)}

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
