"""Cliente de la API pública de aoe2companion (data.aoe2companion.com).

Se usa para buscar partidas con filtros: ranking por tabla, país y ELO; perfiles por nombre;
partidas recientes de varios jugadores a la vez. Las replays se siguen descargando con
community.download_replay (los ID de partida son los mismos).

La API no filtra partidas por civilización, mapa ni región: eso lo hace la app con los
datos que devuelve. Las respuestas se guardan unos minutos para no saturar el servidor.
"""

from __future__ import annotations

import json
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Callable

from . import __version__

API = "https://data.aoe2companion.com/api"
TIMEOUT = 20
CACHE_SECONDS = 180
PAGE_SIZE = 100  # jugadores por página del ranking (fijo en la API)
LEADERBOARDS = ("rm_1v1", "rm_team", "ew_1v1", "ew_team")
USER_AGENT = f"AOETRAINER/{__version__} (+https://github.com/d4vidstuff/AOETRAINER)"


class CompanionError(Exception):
    pass


def _http_get(url: str) -> Any:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
    with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
        return json.loads(response.read())


http_get: Callable[[str], Any] = _http_get
_cache: dict[str, tuple[float, Any]] = {}
_lock = threading.Lock()


def _get(path: str, **params: Any) -> Any:
    query = urllib.parse.urlencode({k: v for k, v in params.items() if v not in (None, "")})
    url = f"{API}{path}" + (f"?{query}" if query else "")
    now = time.monotonic()
    with _lock:
        hit = _cache.get(url)
        if hit and now - hit[0] < CACHE_SECONDS:
            return hit[1]
    try:
        data = http_get(url)
    except urllib.error.HTTPError as exc:
        raise CompanionError(f"aoe2companion respondió con un error ({exc.code}).") from exc
    except (urllib.error.URLError, TimeoutError, OSError, ValueError) as exc:
        raise CompanionError("No se pudo conectar con aoe2companion. Revisá tu conexión.") from exc
    with _lock:
        _cache[url] = (now, data)
    return data


def clear_cache() -> None:
    with _lock:
        _cache.clear()


def _check_board(leaderboard: str) -> str:
    if leaderboard not in LEADERBOARDS:
        raise CompanionError("Tabla desconocida.")
    return leaderboard


def _player(p: dict[str, Any]) -> dict[str, Any]:
    return {
        "profile_id": p.get("profileId"),
        "name": p.get("name"),
        "rank": p.get("rank"),
        "rating": p.get("rating"),
        "max_rating": p.get("maxRating"),
        "games": p.get("games"),
        "wins": p.get("wins"),
        "country": p.get("country"),
        "clan": p.get("clan") or None,
        "last_match": p.get("lastMatchTime"),
        "active": p.get("active"),
    }


def leaderboard_page(leaderboard: str, page: int = 1, country: str | None = None) -> dict[str, Any]:
    data = _get(f"/leaderboards/{_check_board(leaderboard)}", page=max(1, page), country=country or None)
    return {"total": data.get("total") or 0, "players": [_player(p) for p in data.get("players") or []]}


def page_for_rating(leaderboard: str, rating: int, country: str | None = None) -> int:
    """Primera página donde aparecen jugadores con ELO <= rating (ranking ordenado de mayor a menor)."""
    first = leaderboard_page(leaderboard, 1, country)
    pages = max(1, -(-first["total"] // PAGE_SIZE))
    lo, hi = 1, pages
    while lo < hi:
        mid = (lo + hi) // 2
        players = leaderboard_page(leaderboard, mid, country)["players"]
        if players and (players[-1]["rating"] or 0) > rating:
            lo = mid + 1
        else:
            hi = mid
    return lo


def players(
    leaderboard: str = "rm_1v1",
    country: str | None = None,
    min_elo: int | None = None,
    max_elo: int | None = None,
    limit: int = 20,
    active_only: bool = True,
) -> list[dict[str, Any]]:
    """Jugadores del ranking dentro del rango de ELO, de mayor a menor."""
    page = page_for_rating(leaderboard, max_elo, country) if max_elo else 1
    found: list[dict[str, Any]] = []
    for _ in range(5):  # como mucho 5 páginas (500 jugadores)
        chunk = leaderboard_page(leaderboard, page, country)["players"]
        if not chunk:
            break
        for p in chunk:
            rating = p["rating"] or 0
            if max_elo and rating > max_elo:
                continue
            if min_elo and rating < min_elo:
                return found
            if active_only and p["active"] is False:
                continue
            found.append(p)
            if len(found) >= limit:
                return found
        page += 1
    return found


def recommended_pros(leaderboard: str = "rm_1v1", limit: int = 8) -> list[dict[str, Any]]:
    """Los mejores del ranking que jugaron hace poco."""
    return players(leaderboard, limit=limit)


def search_profiles(name: str) -> list[dict[str, Any]]:
    name = name.strip()
    if len(name) < 2:
        return []
    data = _get("/profiles", search=name)
    return [
        {
            "profile_id": p.get("profileId"),
            "name": p.get("name"),
            "country": p.get("country"),
            "clan": p.get("clan") or None,
            "games": int(p["games"]) if str(p.get("games") or "").isdigit() else None,
            "platform": p.get("platformName"),
            "verified": bool(p.get("verified")),
        }
        for p in data.get("profiles") or []
    ]


def _match(m: dict[str, Any]) -> dict[str, Any]:
    plist = [p for team in m.get("teams") or [] for p in team.get("players") or []]
    ratings = [p["rating"] for p in plist if isinstance(p.get("rating"), int)]
    return {
        "match_id": m.get("matchId"),
        "started_at": m.get("started"),
        "finished_at": m.get("finished"),
        "leaderboard": m.get("leaderboardId"),
        "leaderboard_name": m.get("leaderboardName"),
        "map": m.get("mapName"),
        "map_image": m.get("mapImageUrl"),
        "server": m.get("server"),
        "speed": m.get("speedName"),
        "ranked": m.get("leaderboardId") is not None,
        "avg_rating": round(sum(ratings) / len(ratings)) if ratings else None,
        "players": [
            {
                "profile_id": p.get("profileId"),
                "name": p.get("name"),
                "civ": p.get("civ"),
                "civ_name": p.get("civName"),
                "rating": p.get("rating"),
                "rating_diff": p.get("ratingDiff"),
                "won": p.get("won"),
                "team": p.get("team"),
                "country": p.get("country"),
                "color": p.get("colorHex"),
                "verified": bool(p.get("verified")),
            }
            for p in plist
        ],
    }


def matches(profile_ids: list[int], leaderboard: str | None = None, page: int = 1) -> list[dict[str, Any]]:
    """Partidas recientes terminadas de los jugadores indicados (más reciente primero)."""
    ids = [int(i) for i in profile_ids][:20]
    if not ids:
        return []
    data = _get(
        "/matches",
        profile_ids=",".join(str(i) for i in ids),
        leaderboard_ids=_check_board(leaderboard) if leaderboard else None,
        page=max(1, page),
    )
    found = [_match(m) for m in data.get("matches") or [] if m.get("finished") and not m.get("abandoned")]
    return sorted(found, key=lambda m: m["started_at"] or "", reverse=True)
