"""Adaptador a la API comunitaria de Age of Empires II: DE (World's Edge Link).

No es una API oficial documentada; está documentada por la comunidad en
https://librematch.github.io/wiki/. Todo el acceso pasa por este módulo para poder
cambiar de fuente si deja de funcionar.

Datos que se usan:
- getRecentMatchHistory: partidas recientes por nombre exacto (aliases) o por ID de perfil.
- getReplayFiles: URLs firmadas y temporales para descargar las replays (gzip).
"""

from __future__ import annotations

import gzip
import json
import os
import re
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

from . import __version__

BASE_URL = "https://aoe-api.worldsedgelink.com/community/leaderboard/"
TITLE = "age2"
TIMEOUT_SECONDS = 20
DOWNLOAD_TIMEOUT_SECONDS = 60
MAX_REPLAY_BYTES = 64 * 1024 * 1024
USER_AGENT = f"AOETRAINER/{__version__} (+https://github.com/d4vidstuff/AOETRAINER)"


class CommunityError(Exception):
    """La API comunitaria no respondió o respondió algo inesperado."""


class ReplayNotAvailableError(CommunityError):
    """La partida no tiene replay descargable."""


def _http_get(url: str, timeout: float) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        data = response.read(MAX_REPLAY_BYTES + 1)
    if len(data) > MAX_REPLAY_BYTES:
        raise CommunityError("La respuesta es demasiado grande.")
    return data


# Se puede reemplazar en tests para no depender de la red.
http_get: Callable[[str, float], bytes] = _http_get


def _call(endpoint: str, **params: Any) -> dict[str, Any]:
    query = {"title": TITLE}
    for key, value in params.items():
        query[key] = json.dumps(value) if isinstance(value, list) else str(value)
    url = BASE_URL + endpoint + "?" + urllib.parse.urlencode(query)
    try:
        payload = json.loads(http_get(url, TIMEOUT_SECONDS))
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise CommunityError(
            "No se pudo conectar con el servidor de estadísticas del juego. "
            "Revisá la conexión a internet."
        ) from exc
    except ValueError as exc:
        raise CommunityError("El servidor de estadísticas respondió algo inesperado.") from exc
    result = payload.get("result") or {}
    if result.get("code") not in (0, None):
        raise CommunityError(
            f"El servidor de estadísticas devolvió un error: {result.get('message', 'desconocido')}."
        )
    return payload


def _iso(timestamp: int | None) -> str | None:
    if not timestamp:
        return None
    return datetime.fromtimestamp(timestamp, tz=timezone.utc).isoformat()


def _platform(name: str) -> str:
    if name.startswith("/steam/"):
        return "Steam"
    if name.startswith("/xboxlive/"):
        return "Xbox"
    return "Otra"


def _map_name(mapname: str) -> str:
    """Quita la extensión del script del mapa (.rms, .rms2)."""
    return re.sub(r"\.rms\d*$", "", mapname, flags=re.IGNORECASE)


def _format(members: list[dict[str, Any]]) -> str:
    teams: dict[int, int] = {}
    for member in members:
        teams[member.get("teamid", -1)] = teams.get(member.get("teamid", -1), 0) + 1
    if len(teams) == len(members) and len(members) > 2:
        return "Todos contra todos"
    return "v".join(str(size) for size in sorted(teams.values(), reverse=True))


def _summarize_match(match: dict[str, Any], names: dict[int, str]) -> dict[str, Any]:
    members = match.get("matchhistorymember") or []
    results = {r["profile_id"]: r.get("resulttype") for r in match.get("matchhistoryreportresults") or []}
    start, end = match.get("startgametime"), match.get("completiontime")
    replays = [u for u in match.get("matchurls") or [] if (u.get("size") or 0) > 0]
    players = []
    for member in sorted(members, key=lambda m: (m.get("teamid", 0), m.get("profile_id", 0))):
        profile_id = member["profile_id"]
        result = results.get(profile_id, member.get("outcome"))
        players.append(
            {
                "profile_id": profile_id,
                "name": names.get(profile_id, f"Perfil {profile_id}"),
                "team": member.get("teamid"),
                "won": True if result == 1 else False if result == 0 else None,
                "rating_before": member.get("oldrating"),
                "rating_after": member.get("newrating"),
            }
        )
    return {
        "match_id": match["id"],
        "started_at": _iso(start),
        "duration_s": (end - start) if start and end and end > start else None,
        "map": _map_name(match.get("mapname") or ""),
        "automatch": match.get("description") == "AUTOMATCH",
        "format": _format(members),
        "players": players,
        "replay_available": bool(replays),
        "replay_profile_ids": sorted({u["profile_id"] for u in replays}),
    }


def _history(**params: Any) -> dict[str, Any]:
    payload = _call("getRecentMatchHistory", **params)
    payload.setdefault("matchHistoryStats", [])
    payload.setdefault("profiles", [])
    return payload


def find_players(query: str) -> list[dict[str, Any]]:
    """Busca perfiles por nombre exacto (respeta mayúsculas) o por ID de perfil."""
    query = query.strip()
    if not query:
        return []
    if query.isdigit():
        payload = _history(profile_ids=[int(query)])
        wanted = {int(query)}
        profiles = [p for p in payload["profiles"] if p["profile_id"] in wanted]
    else:
        payload = _history(aliases=[query])
        profiles = [p for p in payload["profiles"] if p.get("alias") == query]

    players = []
    for profile in profiles:
        profile_id = profile["profile_id"]
        played = [
            m for m in payload["matchHistoryStats"]
            if any(x["profile_id"] == profile_id for x in m.get("matchhistorymember") or [])
        ]
        last = max((m.get("startgametime") or 0 for m in played), default=0)
        players.append(
            {
                "profile_id": profile_id,
                "name": profile.get("alias") or f"Perfil {profile_id}",
                "country": (profile.get("country") or "").upper() or None,
                "platform": _platform(profile.get("name") or ""),
                "recent_matches": len(played),
                "last_played_at": _iso(last),
            }
        )
    players.sort(key=lambda p: p["last_played_at"] or "", reverse=True)
    return players


def player_matches(profile_id: int) -> list[dict[str, Any]]:
    """Partidas recientes de un perfil, de la más nueva a la más vieja."""
    payload = _history(profile_ids=[profile_id])
    names = {p["profile_id"]: p.get("alias") or f"Perfil {p['profile_id']}" for p in payload["profiles"]}
    matches = [
        _summarize_match(m, names)
        for m in payload["matchHistoryStats"]
        if any(x["profile_id"] == profile_id for x in m.get("matchhistorymember") or [])
    ]
    matches.sort(key=lambda m: m["started_at"] or "", reverse=True)
    return matches


def cache_dir() -> Path:
    base = os.environ.get("LOCALAPPDATA") or os.path.join(Path.home(), ".local", "state")
    return Path(base) / "AOETRAINER" / "replays"


def download_replay(match_id: int, profile_id: int | None = None, cache: bool = True) -> bytes:
    """Descarga la replay de una partida, preferentemente la grabada por profile_id.

    Con `cache`, las replays se guardan en disco para no volver a descargarlas (y el coach
    las ve como "descargadas por el trainer").
    """
    directory = cache_dir()
    if cache and profile_id is not None:
        cached = directory / f"{match_id}_{profile_id}.aoe2record"
        if cached.is_file():
            return cached.read_bytes()

    payload = _call("getReplayFiles", matchIDs=[match_id])
    files = [
        f for f in payload.get("replayFiles") or []
        if f.get("matchhistory_id") == match_id and (f.get("size") or 0) > 0 and f.get("datatype", 0) == 0
    ]
    if not files:
        raise ReplayNotAvailableError("Esta partida no tiene una replay descargable.")
    own = [f for f in files if f.get("profile_id") == profile_id]
    chosen = own[0] if own else max(files, key=lambda f: f["size"])

    try:
        data = http_get(chosen["url"], DOWNLOAD_TIMEOUT_SECONDS)
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise CommunityError("No se pudo descargar la replay.") from exc
    if data[:2] == b"\x1f\x8b":
        try:
            data = gzip.decompress(data)
        except (OSError, EOFError) as exc:
            raise CommunityError("La replay descargada está dañada.") from exc

    if cache:
        try:
            directory.mkdir(parents=True, exist_ok=True)
            (directory / f"{match_id}_{chosen['profile_id']}.aoe2record").write_bytes(data)
        except OSError:
            pass  # Sin caché no se pierde nada: solo se vuelve a descargar.
    return data
