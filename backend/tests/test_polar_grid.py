from fastapi.testclient import TestClient
import pytest

from backend.app.config import DEM_NAME, RAW
from backend.app.ephemeris import missing_kernels
from backend.app.main import app
from backend.app.polar_grid import EXTENT_KM, GridRequest, _evaluate, coordinates, grid, read_tile, save_tile, standardized
from backend.app.scenarios import Scenario


SCENARIO = Scenario(latitude_deg=-85.9948, longitude_deg=-0.23578, landing_utc="2028-08-05T00:00:00Z")


def test_overview_coordinates_and_default_detail():
    overview = GridRequest(scenario=SCENARIO)
    assert (0, 0) in grid(overview)
    assert coordinates(0, 0) == (-90, 0)
    assert coordinates(EXTENT_KM, 0) == pytest.approx((-80, 90))
    detail = grid(GridRequest(scenario=SCENARIO, tile=(-1, 15)))
    assert len(detail) == 64
    assert detail[0] == (-8, 120)
    assert detail[-1] == (-1, 127)
    assert standardized(overview).scenario.duration_hours == 72


def test_binary_tile_roundtrip(tmp_path):
    row = [0, 1, -90, 0, 123, 3, None, *range(12), "always", 75.0]
    data = {"columns": list(range(21)), "cells": [row], "spacing_km": 1}
    path = tmp_path / "test.npz"
    save_tile(path, data)
    assert read_tile(path) == data


def test_invalid_grid_job_key():
    response = TestClient(app).get("/api/feasibility-grid/not-a-job")
    assert response.status_code == 404


def test_grid_runs_real_terrain_engine():
    if missing_kernels() or not (RAW / DEM_NAME).is_file():
        pytest.skip("Local science dataset required.")
    spec = standardized(GridRequest(scenario=SCENARIO))
    row = _evaluate((-0.5, 121.5, spec.model_dump_json()))
    assert row[4] is not None
    assert row[5] in (1, 2, 3)
    assert 0 <= row[7] <= row[8] <= row[9] <= 72
