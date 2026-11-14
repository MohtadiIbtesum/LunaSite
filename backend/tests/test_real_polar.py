from datetime import datetime, timezone
from math import isfinite

import pytest

from backend.app.ephemeris import missing_kernels
from backend.app.planning import SlipRequest, launch_slip
from backend.app.scenarios import Scenario, run_scenario
from backend.app.terrain import DEM

BASE = Scenario(latitude_deg=-85.9948, longitude_deg=-0.23578,
                landing_utc=datetime(2028, 8, 5, tzinfo=timezone.utc))


@pytest.fixture(autouse=True)
def require_science_data():
    if not DEM.is_file() or missing_kernels():
        pytest.skip("Requires the verified NASA kernels and polar LOLA raster.")


def test_real_terrain_and_windows():
    result = run_scenario(BASE)
    assert result["terrain_coverage"] == "complete"
    assert result["verdict"]["status"] == "MARGINAL"
    assert all(isfinite(angle) for angle in result["horizon"]["sun"])
    assert result["metrics"]["terrain"]["golden"]["first_24h"]["total_hours"] == 24


def test_launch_slip_omits_missing_coverage_from_rankings():
    analysis = launch_slip(SlipRequest(scenario=BASE, days=1, distance_km=150))
    assert len(analysis["rows"]) > 3
    selected = [row for row in analysis["rows"] if row["distance_km"] == 0 and row["offset_days"] == 0]
    assert selected[0]["score"] == pytest.approx(100)
    for option in analysis["date_options"] + analysis["site_options"]:
        assert option["score"] is not None and option["status"] in {"PASS", "MARGINAL"}
