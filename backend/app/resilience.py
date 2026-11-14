"""Evaluate how many candidate landing times meet the same mission rules."""
from datetime import timedelta
from functools import lru_cache
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from .scenarios import Scenario, run_scenario, utc
from .terrain import DEM


class ResilienceRequest(BaseModel):
    scenario: Scenario
    days: int = Field(30, ge=1, le=30)
    step_hours: Literal[6, 24] = 24
    marginal_credit: float = Field(0.5, ge=0, le=1)

    @model_validator(mode="after")
    def check_date_range(self):
        for offset in (-self.days, self.days):
            if not 1900 <= (self.scenario.landing_utc + timedelta(days=offset)).year <= 2100:
                raise ValueError("The resilience window must stay within 1900–2100.")
        return self


def summarize_resilience(rows, marginal_credit):
    passes = sum(row["status"] == "PASS" for row in rows)
    marginal = sum(row["status"] == "MARGINAL" for row in rows)
    unknown = sum(row["status"] == "INSUFFICIENT DATA" for row in rows)
    weight = {"PASS": 1, "MARGINAL": marginal_credit, "FAIL": 0}
    score = None if unknown else 100 * (passes + marginal_credit * marginal) / len(rows)
    after = [row for row in rows if row["offset_hours"] >= 0]
    first_failure = next((row for row in after if row["status"] == "FAIL"), None)
    consecutive = None
    if after[0]["status"] == "PASS":
        consecutive = 0
        for row in after:
            if row["status"] != "PASS":
                break
            consecutive = row["offset_hours"]

    curve = []
    total = 0.0
    missing = 0
    for index, row in enumerate(after, 1):
        total += weight.get(row["status"], 0)
        missing += row["status"] not in weight
        curve.append({"offset_hours": row["offset_hours"], "percent": None if missing else 100 * total / index})

    return {
        "score": score, "passes": passes, "marginal": marginal, "unknown": unknown, "total": len(rows),
        "consecutive_pass_hours": consecutive, "first_failure": first_failure, "survival_curve": curve,
        "worst_sun_h": None if unknown else min(row["sun_h"] for row in rows),
        "worst_earth_h": None if unknown else min(row["earth_h"] for row in rows),
    }


def _landing_row(scenario, offset):
    shifted = scenario.model_copy(update={
        "landing_utc": scenario.landing_utc + timedelta(hours=offset), "duration_hours": 24,
    })
    result = run_scenario(shifted)
    terrain = result["metrics"]["terrain"]
    covered = result["terrain_coverage"] == "complete"

    def visible(body):
        summary = terrain[body]["first_24h"]
        return summary["total_hours"] if covered and summary is not None else None

    return {"utc": utc(shifted.landing_utc), "offset_hours": offset, "status": result["verdict"]["status"],
            "reason": result["verdict"]["limiting_factor"], "sun_h": visible("sun"), "earth_h": visible("earth")}


@lru_cache(maxsize=96)
def _score(serialized, signature):
    spec = ResilienceRequest.model_validate_json(serialized)
    radius = spec.days * 24
    nominal = _landing_row(spec.scenario, 0)
    if nominal["status"] == "INSUFFICIENT DATA":
        # The scenario's terrain completeness is time-independent.
        rows = [{**nominal, "utc": utc(spec.scenario.landing_utc + timedelta(hours=offset)), "offset_hours": offset}
                for offset in range(-radius, radius + 1, spec.step_hours)]
    else:
        rows = [nominal if offset == 0 else _landing_row(spec.scenario, offset)
                for offset in range(-radius, radius + 1, spec.step_hours)]
    return {**summarize_resilience(rows, spec.marginal_credit), "rows": rows,
            "days": spec.days, "step_hours": spec.step_hours, "marginal_credit": spec.marginal_credit}


def slip_proof(spec):
    stat = DEM.stat() if DEM.is_file() else None
    signature = (stat.st_size, stat.st_mtime_ns) if stat is not None else None
    scenario = spec.scenario.model_copy(update={"duration_hours": 24, "panel_mode": "horizontal"})
    return _score(spec.model_copy(update={"scenario": scenario}).model_dump_json(), signature)
