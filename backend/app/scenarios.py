from dataclasses import asdict
from datetime import datetime, timedelta, timezone
from functools import lru_cache
import json
from typing import Literal

from pydantic import AwareDatetime, BaseModel, Field, field_validator

from .config import DEM_NAME, FRAME, KERNEL_NAMES, ROOT
from .ephemeris import positions
from .feasibility import PRESETS, Rules, evaluate
from .metrics import disk_state, intersection, panel_incidence, summarize, windows
from .terrain import horizons, interpolate_horizon, sphere_horizon

MODEL = "lunasite-0.1"
CATALOG = json.loads((ROOT / "data/catalog/sites.json").read_text(encoding="utf-8"))


class CustomRules(BaseModel):
    continuous_sun_hours: float = Field(8, ge=0, le=24)
    dte_hours: float = Field(6, ge=0, le=24)
    critical_sun_deg: float = Field(5, ge=0, le=90)
    critical_hours: float = Field(2, gt=0, le=24)
    marginal_fraction: float = Field(0.1, ge=0, le=0.5)


class Scenario(BaseModel):
    latitude_deg: float = Field(ge=-90, le=90)
    longitude_deg: float = Field(ge=-180, le=180)
    landing_utc: AwareDatetime
    panel_height_m: float = Field(1.5, ge=0, le=50)
    antenna_height_m: float = Field(2, ge=0, le=50)
    elevation_m: float | None = Field(None, ge=-12_000, le=15_000)
    duration_hours: int = Field(24, ge=24, le=2160)
    step_minutes: Literal[10, 15, 20, 30] = 20
    preset: Literal["lander", "rover", "relay", "custom"] = "lander"
    custom_rules: CustomRules = Field(default_factory=CustomRules)
    panel_mode: Literal["horizontal", "vertical", "tracking", "polar_tilt"] = "horizontal"

    @field_validator("landing_utc")
    @classmethod
    def utc_coverage(cls, value):
        value = value.astimezone(timezone.utc)
        if not 1900 <= value.year <= 2100:
            raise ValueError("Choose a UTC landing date from 1900 through 2100")
        return value


def utc(instant):
    return instant.isoformat().replace("+00:00", "Z")


def run_scenario(scenario):
    from .terrain import DEM

    stat = DEM.stat() if DEM.is_file() else None
    fingerprint = (stat.st_size, stat.st_mtime_ns) if stat is not None else None
    return _run(scenario.model_dump_json(), fingerprint)


@lru_cache(maxsize=32)
def _run(serialized, dem_fingerprint):
    scenario = Scenario.model_validate_json(serialized)
    start = scenario.landing_utc
    end = scenario.duration_hours * 3600
    rules = Rules(**scenario.custom_rules.model_dump()) if scenario.preset == "custom" else PRESETS[scenario.preset]
    critical_end = rules.critical_hours * 3600
    seconds = sorted(set(range(0, end, scenario.step_minutes * 60)) | {end, critical_end, 86400})
    times = [start + timedelta(seconds=value) for value in seconds]
    heights = [scenario.panel_height_m, scenario.antenna_height_m]
    masks = horizons(scenario.latitude_deg, scenario.longitude_deg, *heights)
    terrain = "complete" if all(mask.complete for mask in masks) else (
        "partial" if masks[0].elevation_m is not None else "unavailable"
    )
    ground = masks[0].elevation_m
    if ground is None:
        ground = scenario.elevation_m if scenario.elevation_m is not None else 0.0
    geometry = positions(times, scenario.latitude_deg, scenario.longitude_deg, ground + heights[0], ground + heights[1])

    margins = {"sun": [], "earth": []}
    geometric = {"sun": [], "earth": []}
    samples = []
    for instant, record in zip(times, geometry):
        sample = {"utc": utc(instant)}
        for (body, direction), mask, height in zip(record.items(), masks, heights):
            azimuth, elevation = direction["azimuth_deg"], direction["elevation_deg"]
            angular_radius = direction["angular_radius_deg"]
            local_horizon = interpolate_horizon(mask.angles_deg, azimuth)
            reference = sphere_horizon(height)
            limb = angular_radius if body == "sun" else 0
            geometric[body].append(elevation + limb - reference)
            margins[body].append(elevation + limb - local_horizon if local_horizon is not None else None)
            sample[body] = {
                **direction,
                "horizon_deg": local_horizon,
                "terrain_state": disk_state(elevation, angular_radius, local_horizon),
                "geometric_state": disk_state(elevation, angular_radius, reference),
                "terrain_blocks": None if local_horizon is None else geometric[body][-1] > 0 >= margins[body][-1],
            }
        sun = sample["sun"]
        sample["panel_index"] = None if margins["sun"][-1] is None else (
            panel_incidence(sun["azimuth_deg"], sun["elevation_deg"], scenario.panel_mode)
            if margins["sun"][-1] > 0 else 0.0
        )
        samples.append(sample)

    terrain_intervals = {body: windows(seconds, series) for body, series in margins.items()}
    geo_intervals = {body: windows(seconds, series) for body, series in geometric.items()}
    metrics = {}
    rendered = {}
    for name, interval_set in (("terrain", terrain_intervals), ("geometric", geo_intervals)):
        interval_set["golden"] = intersection(interval_set["sun"], interval_set["earth"])
        metrics[name] = {body: {"window": summarize(intervals), "first_24h": summarize(intervals, 86400)}
                         for body, intervals in interval_set.items()}
        rendered[name] = {body: None if intervals is None else [
            {"start_utc": utc(start + timedelta(seconds=round(a))),
             "end_utc": utc(start + timedelta(seconds=round(b))), "start_seconds": a, "end_seconds": b}
            for a, b in intervals] for body, intervals in interval_set.items()}
    critical = min(sample["sun"]["elevation_deg"] for s, sample in zip(seconds, samples) if s <= critical_end)
    verdict = evaluate(
        rules,
        metrics["terrain"]["sun"]["first_24h"] if terrain == "complete" else None,
        metrics["terrain"]["earth"]["first_24h"] if terrain == "complete" else None,
        critical,
    )
    warnings = ["Earth visibility is geometric line of sight. Panel index is relative incidence only."]
    if terrain != "complete":
        warnings.append("Terrain coverage is incomplete. The mission verdict requires full terrain coverage.")
    return {
        "model": MODEL, "scenario": scenario.model_dump(mode="json"), "frame": FRAME,
        "kernels": KERNEL_NAMES, "dem": DEM_NAME if terrain != "unavailable" else None,
        "terrain_coverage": terrain, "elevation_m": ground, "warnings": warnings,
        "horizon": {"sun": masks[0].angles_deg, "earth": masks[1].angles_deg, "range_km": masks[0].range_m / 1000},
        "samples": samples, "metrics": metrics, "intervals": rendered,
        "verdict": {**verdict, "settings": asdict(rules)},
    }
