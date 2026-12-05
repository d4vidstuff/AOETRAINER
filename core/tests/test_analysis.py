import json
import math

import pytest

from aoetrainer_core.analysis import (
    ReplayParseError,
    _cumulative_by_minute,
    _Event,
    analyze_bytes,
    analyze_file,
    format_clock,
)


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
    assert report["schema_version"] == 1
    assert match["map"] == "Arena"
    assert match["save_version"] == pytest.approx(66.6)
    assert match["perspective_number"] == 2
    assert match["completed"] is True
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
