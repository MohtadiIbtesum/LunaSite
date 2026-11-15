"""Regional screening on a polar stereographic grid using the site engine."""
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor, as_completed
from datetime import timedelta
from functools import lru_cache
import hashlib
import json
from math import atan, atan2, degrees, hypot
import multiprocessing
import os
from pathlib import Path
from threading import Lock
from typing import Literal
from uuid import uuid4

import numpy as np
from pydantic import BaseModel, Field

from .config import PROCESSED
from .ephemeris import missing_kernels
from .metrics import summarize
from .resilience import ResilienceRequest, slip_proof
from .scenarios import MODEL, Scenario, run_scenario
from .terrain import DEM, RADIUS_M, lola_coordinates

EXTENT_KM = float(lola_coordinates(-80, 90)[0]) / 1000
TILE_SIZE = 8
OVERVIEW_KM = 50
FORMAT = 2
STATUS = ("INSUFFICIENT DATA", "FAIL", "MARGINAL", "PASS")
METRICS = ("sun", "earth", "golden")
CACHE = PROCESSED / "feasibility"


def grid_workers():
    default = min(4, os.cpu_count() or 1)
    configured = int(os.getenv("LUNASITE_GRID_WORKERS", str(default)))
    return max(1, min(default, configured))


class GridRequest(BaseModel):
    scenario: Scenario
    spacing_km: Literal[0.5, 1, 2, 3, 4, 5] = 1
    tile: tuple[int, int] | None = None
    assessment_days: int = Field(0, ge=0, le=30)
    include_resilience: bool = False


def coordinates(x, y):
    return degrees(2 * atan(hypot(x, y) * 500 / RADIUS_M)) - 90, degrees(atan2(x, y))


def grid(spec):
    spacing = spec.spacing_km if spec.tile is not None else OVERVIEW_KM
    if spec.tile is None:
        radius = int(EXTENT_KM / spacing)
        rows = ((x, y) for y in range(-radius, radius + 1) for x in range(-radius, radius + 1))
    else:
        east, north = spec.tile
        rows = ((x, y) for y in range(north * TILE_SIZE, (north + 1) * TILE_SIZE)
                for x in range(east * TILE_SIZE, (east + 1) * TILE_SIZE))
    return [(x * spacing, y * spacing) for x, y in rows if hypot(x * spacing, y * spacing) <= EXTENT_KM]


def standardized(spec):
    scenario = spec.scenario.model_copy(update={
        "latitude_deg": -90.0, "longitude_deg": 0.0, "elevation_m": None, "duration_hours": 72,
    })
    return spec.model_copy(update={"scenario": scenario, "spacing_km": spec.spacing_km if spec.tile else 1})


def fingerprint(spec):
    stat = DEM.stat()
    source = f"{FORMAT}:{MODEL}:{stat.st_size}:{stat.st_mtime_ns}:{spec.model_dump_json()}"
    return hashlib.sha256(source.encode()).hexdigest()[:32]


def _evaluate(payload):
    x, y, serialized = payload
    spec = GridRequest.model_validate_json(serialized)
    latitude, longitude = coordinates(x, y)
    base = spec.scenario.model_copy(update={"latitude_deg": latitude, "longitude_deg": longitude})
    result = run_scenario(base)
    status = result["verdict"]["status"]
    reason = result["verdict"]["limiting_factor"]
    full = result["terrain_coverage"] == "complete"
    metrics = []
    longest = []
    for kind in METRICS:
        intervals = result["intervals"]["terrain"][kind]
        ranges = [(item["start_seconds"], item["end_seconds"]) for item in intervals] if full else None
        metrics.extend(None if ranges is None else summarize(ranges, hours * 3600)["total_hours"]
                       for hours in (24, 48, 72))
        longest.append(None if ranges is None else summarize(ranges)["longest_hours"])

    contour = None
    if spec.assessment_days:
        verdicts = [status]
        for offset in range(-spec.assessment_days, spec.assessment_days + 1):
            if offset:
                shifted = base.model_copy(update={"landing_utc": base.landing_utc + timedelta(days=offset), "duration_hours": 24})
                verdicts.append(run_scenario(shifted)["verdict"]["status"])
        if "INSUFFICIENT DATA" not in verdicts:
            passes = verdicts.count("PASS")
            contour = ("always" if passes == len(verdicts) else "never" if passes == 0
                       else "date_only" if passes == 1 and status == "PASS" else "variable")
    score = None
    if spec.include_resilience and full:
        score = slip_proof(ResilienceRequest(scenario=base))["score"]
    return [x, y, latitude, longitude, result["elevation_m"] if result["terrain_coverage"] != "unavailable" else None,
            STATUS.index(status), reason, *metrics, *longest, contour, score]


def compute(spec, progress=lambda done, total: None, workers=1):
    points = grid(spec)
    if not points:
        raise ValueError("This tile is outside the south-polar grid.")
    tasks = [(x, y, spec.model_dump_json()) for x, y in points]
    cells = []
    if workers > 1:
        with ProcessPoolExecutor(max_workers=workers, mp_context=multiprocessing.get_context("spawn")) as pool:
            futures = {pool.submit(_evaluate, task): i for i, task in enumerate(tasks)}
            completed = {}
            for future in as_completed(futures):
                completed[futures[future]] = future.result()
                progress(len(completed), len(tasks))
            cells = [completed[i] for i in range(len(tasks))]
    else:
        for task in tasks:
            cells.append(_evaluate(task))
            progress(len(cells), len(tasks))
    return {"extent_km": EXTENT_KM, "spacing_km": spec.spacing_km if spec.tile else OVERVIEW_KM,
            "tile": spec.tile, "assessment_days": spec.assessment_days, "scenario": spec.scenario.model_dump(mode="json"),
            "columns": ["x_km", "y_km", "latitude_deg", "longitude_deg", "elevation_m", "status", "limiting_factor",
                        *[f"{kind}_{hours}h" for kind in METRICS for hours in (24, 48, 72)],
                        *[f"longest_{kind}_h" for kind in METRICS], "contour", "slip_proof"], "cells": cells}


def save_tile(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    rows = data["cells"]
    numeric_columns = [i for i in range(len(data["columns"])) if i not in (6, 19)]
    metadata = {key: value for key, value in data.items() if key != "cells"}
    temporary = path.with_name(f"{path.stem}-{uuid4().hex}.npz")
    try:
        np.savez_compressed(temporary, values=np.array([[row[i] if row[i] is not None else np.nan
                             for i in numeric_columns] for row in rows], dtype=np.float32),
                            reasons=np.array([row[6] or "" for row in rows]),
                            contours=np.array([row[19] or "" for row in rows]), metadata=json.dumps(metadata))
        os.replace(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)


@lru_cache(maxsize=32)
def read_tile(path):
    with np.load(path, allow_pickle=False) as data:
        result = json.loads(data["metadata"].item())
        result["cells"] = []
        for values, reason, contour in zip(data["values"], data["reasons"], data["contours"]):
            row = [None if np.isnan(value) else float(value) for value in values]
            row[5] = int(row[5])
            row.insert(6, str(reason) or None)
            row.insert(19, str(contour) or None)
            result["cells"].append(row)
    return result


class GridJobs:
    def __init__(self):
        self.lock = Lock()
        self.pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="feasibility-grid")
        self.pending = {}
        self.failed = {}

    def _produce(self, key, spec):
        def progress(done, total):
            with self.lock:
                self.pending[key] = (done, total)

        try:
            save_tile(CACHE / f"{key}.npz", compute(spec, progress, grid_workers()))
        except Exception as error:
            with self.lock:
                if len(self.failed) >= 16:
                    self.failed.pop(next(iter(self.failed)))
                self.failed[key] = str(error)
        finally:
            with self.lock:
                self.pending.pop(key, None)

    def start(self, request):
        if missing_kernels() or not DEM.is_file():
            raise FileNotFoundError("The grid requires the JPL kernels and the south-polar LOLA DEM.")
        spec = standardized(request)
        points = grid(spec)
        if not points:
            raise ValueError("This tile is outside the south-polar grid.")
        days = 30 if spec.include_resilience else spec.assessment_days
        if days and any(not 1900 <= (spec.scenario.landing_utc + timedelta(days=offset)).year <= 2100
                        for offset in (-days, days)):
            raise ValueError("The assessment window must stay within 1900–2100.")
        key = fingerprint(spec)
        with self.lock:
            if key not in self.pending and not (CACHE / f"{key}.npz").is_file():
                if len(self.pending) >= 2:
                    raise OverflowError("The grid queue is full. Try again when the current calculation finishes.")
                self.failed.pop(key, None)
                self.pending[key] = (0, len(points))
                self.pool.submit(self._produce, key, spec)
        return self.status(key)

    def status(self, key):
        path = CACHE / f"{key}.npz"
        if path.is_file():
            return {"id": key, "status": "ready", "grid": read_tile(path)}
        with self.lock:
            if key in self.pending:
                done, total = self.pending[key]
                return {"id": key, "status": "working", "done": done, "total": total}
            if key in self.failed:
                return {"id": key, "status": "failed", "error": self.failed[key]}
        return None


jobs = GridJobs()
