import json
import math

import pytest

from aoetrainer_core.analysis import (
    ReplayParseError,
    _cumulative_by_minute,
    _Event,
    analyze_bytes,
    analyze_file,
    build_report,
    format_clock,
)
from aoetrainer_core.parsing import _age_from_system_message, parse_with_aoe2rec, parse_with_mgz


@pytest.fixture(scope="module")
def report(complete_replay):
    return analyze_file(str(complete_replay))


@pytest.fixture(scope="module")
def incomplete_report(incomplete_replay):
    return analyze_file(str(incomplete_replay))


def by_number(report, number):
    return next(p for p in report["players"] if p["number"] == number)


def test_match_metadata(report):
    match = report["match"]
    assert report["schema_version"] == 2
    assert match["map"] == "Arena"
    assert match["save_version"] == pytest.approx(66.6)
    assert match["perspective_number"] == 2
    assert match["completed"] is True
    assert match["parser"] == "aoe2rec"
    assert match["has_ai"] is False and match["difficulty"] is None
    assert match["played_at"] == "2025-10-14T17:31:55+00:00"
    assert 36 * 60 < match["duration_s"] < 38 * 60


def test_players(report):
    p1, p2 = by_number(report, 1), by_number(report, 2)
    assert (p1["civilization"], p2["civilization"]) == ("Burgundians", "Turks")
    assert p1["winner"] is True and p2["winner"] is False
    assert p2["is_perspective"] and not p1["is_perspective"]
    assert p1["team"] == [1] and p2["team"] == [2]


def test_age_times(report):
    p1, p2 = by_number(report, 1), by_number(report, 2)
    # Llegada a Feudal según el anuncio del juego: 11:45.786 y 10:32.414.
    assert p1["ages"]["feudal"]["reached_s"] == pytest.approx(705.786)
    assert p2["ages"]["feudal"]["reached_s"] == pytest.approx(632.414)
    # El clic a Feudal de los Turcos ocurre 130 s antes: el tiempo de investigación estándar.
    assert p2["ages"]["feudal"]["reached_s"] - p2["ages"]["feudal"]["clicked_s"] == pytest.approx(130, abs=0.1)
    assert p2["ages"]["imperial"] == {"clicked_s": None, "reached_s": None}
    for player in (p1, p2):
        for age in player["ages"].values():
            if age["clicked_s"] is not None and age["reached_s"] is not None:
                assert age["clicked_s"] < age["reached_s"]


def test_villager_series(report):
    duration = report["match"]["duration_s"]
    for player in report["players"]:
        series = player["villagers_queued_by_minute"]
        assert len(series) == math.ceil(duration / 60)
        assert series == sorted(series)
        assert series[-1] == player["villagers_queued_total"]
        assert 0 < player["villagers_queued_before_feudal_click"] <= player["villagers_queued_total"]


def test_eco_techs_sorted_by_reference_order(report):
    p1 = by_number(report, 1)
    names = [t["name"] for t in p1["eco_techs"]]
    assert "Loom" in names and "Horse Collar" in names
    assert all(t["time_s"] >= 0 for t in p1["eco_techs"])


def test_insights_for_perspective_player(report):
    texts = [i["text"] for i in report["insights"]]
    assert all(i["player_number"] == 2 for i in report["insights"])
    assert "Llegaste a Feudal a las 10:32, 1:13 antes que _LY_抖音肥龙." in texts
    assert any(t.startswith("Encolaste ") and "antes del clic a Feudal (8:22)" in t for t in texts)
    assert any(t.startswith("No llegaste a Imperial; _LY_抖音肥龙 llegó a las 28:27") for t in texts)


def test_complete_replay_has_no_warnings(report):
    assert report["data_quality"] == {
        "commands_complete": True,
        "undecoded_commands": 0,
        "warnings": [],
    }


def test_report_is_json_serializable(report):
    assert json.loads(json.dumps(report)) == report


def test_incomplete_replay_hides_villager_metrics(incomplete_report):
    # La versión 61.5 no la lee aoe2rec: entra por mgz, que no decodifica las colas.
    assert incomplete_report["match"]["parser"] == "mgz"
    quality = incomplete_report["data_quality"]
    assert quality["commands_complete"] is False
    assert quality["undecoded_commands"] > 0
    assert len(quality["warnings"]) == 1
    for player in incomplete_report["players"]:
        assert player["villagers_queued_total"] is None
        assert player["villagers_queued_before_feudal_click"] is None
        assert player["villagers_queued_by_minute"] is None
        assert player["ages"]["feudal"]["reached_s"] is not None
    kinds = {i["kind"] for i in incomplete_report["insights"]}
    assert kinds == {"age"}


def test_analyze_bytes_matches_file(complete_replay, report):
    assert analyze_bytes(complete_replay.read_bytes()) == report


@pytest.mark.parametrize("data", [b"", b"esto no es una replay", b"\x00" * 4096])
def test_rejects_invalid_files(data):
    with pytest.raises(ReplayParseError):
        analyze_bytes(data)


@pytest.mark.parametrize(
    ("seconds", "expected"),
    [(0, "0:00"), (59.9, "0:59"), (60, "1:00"), (705.786, "11:45"), (3725, "1:02:05")],
)
def test_format_clock(seconds, expected):
    assert format_clock(seconds) == expected


def test_cumulative_by_minute_boundaries():
    events = [_Event(0.5), _Event(60.0, 2), _Event(60.1), _Event(179.0, 5)]
    assert _cumulative_by_minute(events, 150) == [3, 4, 9]
    assert _cumulative_by_minute([], 0) == [0]


def test_current_game_version(current_replay):
    report = analyze_file(str(current_replay))
    assert report["match"]["save_version"] == pytest.approx(68.9)
    assert report["match"]["parser"] == "aoe2rec"
    assert report["data_quality"]["commands_complete"] is True
    p1, p2 = by_number(report, 1), by_number(report, 2)
    assert (p1["civilization"], p2["civilization"]) == ("Lithuanians", "Spanish")
    assert p1["is_perspective"] and p1["winner"] is True and p2["winner"] is False
    assert p1["ages"]["feudal"] == {"clicked_s": pytest.approx(490.175), "reached_s": pytest.approx(642.197)}
    assert p2["ages"]["castle"]["reached_s"] == pytest.approx(1108.975)
    assert p1["villagers_queued_before_feudal_click"] == 26
    assert "Llegaste a Feudal a las 10:42, 2:11 antes que M@ltek." in [i["text"] for i in report["insights"]]


def test_parsers_agree_on_shared_version(complete_replay):
    data = complete_replay.read_bytes()
    from_aoe2rec = build_report(parse_with_aoe2rec(data))
    from_mgz = build_report(parse_with_mgz(data))
    for a, m in zip(from_aoe2rec["players"], from_mgz["players"]):
        for key in ("name", "civilization", "color", "team", "winner", "eapm", "ages",
                    "villagers_queued_total", "villagers_queued_by_minute", "eco_techs"):
            assert a[key] == m[key], key


def _chat(number, message, agp=None):
    return {"player": number, "message": message, "messageAGP": f"@#{number}{message}" if agp is None else agp}


@pytest.mark.parametrize(
    ("payload", "expected"),
    [
        (_chat(2, "<player_id,2,0> advanced to the Feudal Age."), "feudal"),
        (_chat(1, "<player_id,1,0> avanzó a la Edad de los Castillos."), "castle"),
        (_chat(2, "<player_id,2,1>, yeni bir çağa ulaştı: İmparatorluk Çağı."), "imperial"),
        (_chat(2, "Mars_zZ 升级至封建时代。"), "feudal"),
        # Un jugador que escribe el texto en el chat no cuenta como avance de edad.
        (_chat(1, "Original AI advanced to the Imperial Age.", agp=""), None),
        (_chat(1, "Feudal Age!", agp="@#12 Pepe: Feudal Age!"), None),
        (_chat(1, "<player_id,1,0> gg"), None),
    ],
)
def test_age_from_system_message(payload, expected):
    assert _age_from_system_message(payload, payload["player"]) == expected


def test_warns_when_age_messages_are_not_recognized(complete_replay):
    match = parse_with_aoe2rec(complete_replay.read_bytes())
    match.uptimes = []
    report = build_report(match)
    assert any("idioma" in w for w in report["data_quality"]["warnings"])


# --- Análisis profundo (schema 2) -------------------------------------------------------------

from aoetrainer_core.analysis import tc_idle_seconds  # noqa: E402
from aoetrainer_core.parsing import _build_id, _trade, _wall  # noqa: E402


def test_tc_idle_counts_gaps_until_feudal_click():
    # Sin nada encolado al empezar: 10 s parado, luego 2 aldeanos seguidos (50 s), 15 s parado.
    assert tc_idle_seconds([(10, 25), (20, 25), (75, 25)], 120) == pytest.approx(10 + 15 + 20)
    # Telar en el medio de la cola: no hay huecos.
    assert tc_idle_seconds([(0, 25), (25, 25), (50, 25)], 75) == 0
    # Lo encolado después del clic no cuenta.
    assert tc_idle_seconds([(0, 25), (200, 25)], 100) == pytest.approx(75)


def test_decodes_raw_commands():
    house = {"data": [2, 0, 0, 0, 0, 0, 8, 66, 0, 0, 112, 65, 70, 0, 0, 0, 255, 255, 255, 255, 255, 255, 255, 255, 0, 0, 0, 1, 46, 37, 0, 0, 48, 37, 0, 0]}
    assert _build_id(house) == 70
    palisade = {"data": [1, 0, 0, 0, 95, 0, 45, 0, 99, 0, 45, 0, 72, 0, 0, 0, 255, 255, 255, 255, 0, 0, 1, 1, 180, 40, 0, 0]}
    assert _wall(palisade) == (72, 5)
    assert _trade({"data": [1, 0, 5, 0, 53, 41, 0, 0]}) == (1, 5)
    assert _trade({"data": [9, 0, 1, 0, 53, 41, 0, 0]}) is None
    assert _build_id({"data": [1, 0]}) is None


def test_production_buildings_and_tc_idle(current_replay):
    report = analyze_file(str(current_replay))
    viper, rival = by_number(report, 1), by_number(report, 2)
    assert viper["tc_idle_before_feudal_s"] == pytest.approx(0.9, abs=0.5)
    assert rival["tc_idle_before_feudal_s"] > 200
    # Telar después del clic: 8:10 de producción sin parar son 19 aldeanos.
    assert viper["villagers_ideal_before_feudal_click"] == 19
    knights = viper["production"][0]
    assert (knights["unit_id"], knights["category"], knights["count"]) == (38, "cavalry", 18)
    assert viper["military_by_age"]["castle"] == {"cavalry": 18, "monk": 2}
    assert viper["first_military_s"] == pytest.approx(954.138)
    counts = {b["building_id"]: b["count"] for b in viper["buildings"]}
    assert counts[70] == 21 and counts[50] == 24 and counts[101] == 3
    assert len(viper["town_centers_built"]) == 1
    assert sum(viper["actions_by_minute"]) > 0
    assert any(r["tech_id"] == 101 for r in viper["research"])
    texts = [i["text"] for i in report["insights"]]
    assert "Tu primera unidad militar fue Jinete a las 15:54; la de M@ltek, Monje a las 19:18." in texts
    assert any(t.startswith("En Castillos encolaste 20 unidades militares, sobre todo caballería (18)") for t in texts)
    assert any("Forja" in t for t in texts)
    assert any(t.startswith("Produjiste aldeanos casi sin parar") for t in texts)


def test_market_and_walls_from_replay(complete_replay):
    report = analyze_file(str(complete_replay))
    seller = by_number(report, 2)
    assert seller["market"]["sold"]["wood"] >= 200
    assert seller["walls"]["palisade_tiles"] >= 1
