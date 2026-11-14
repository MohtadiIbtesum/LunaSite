from datetime import timedelta
from typing import Annotated

from pydantic import BaseModel, Field

from .geometry import distance_km
from .scenarios import CATALOG, Scenario, run_scenario, utc
from .resilience import ResilienceRequest, slip_proof

STATUS_ORDER = {"PASS": 0, "MARGINAL": 1, "FAIL": 2, "INSUFFICIENT DATA": 3}


class SlipRequest(BaseModel):
    scenario: Scenario
    days: Annotated[int, Field(ge=1, le=21)] = 14
    distance_km: Annotated[float, Field(gt=0, le=500)] = 150


def planning_row(scenario, name, distance, offset):
    result = run_scenario(scenario)
    first_day = result["metrics"]["terrain"]
    totals = {
        body: first_day[body]["first_24h"]["total_hours"]
        if first_day[body]["first_24h"] is not None and result["terrain_coverage"] == "complete" else None
        for body in ("sun", "earth", "golden")
    }
    return {
        "name": name, "distance_km": distance, "offset_days": offset, "landing_utc": utc(scenario.landing_utc),
        "status": result["verdict"]["status"], "limiting_factor": result["verdict"]["limiting_factor"],
        "hours": totals, "score": None if totals["golden"] is None else
        (0.4 * totals["sun"] + 0.4 * totals["earth"] + 0.2 * totals["golden"]) / 24 * 100,
    }


def launch_slip(request):
    base = request.scenario
    sites = [("Selected coordinates", 0.0, base)]
    for site in CATALOG:
        lat, lon = site["latitude_deg"], site["longitude_deg"]
        distance = distance_km(base.latitude_deg, base.longitude_deg, lat, lon)
        if 1e-5 < distance <= request.distance_km and lat <= -80:
            scenario = base.model_copy(update={"latitude_deg": lat, "longitude_deg": lon, "elevation_m": site["elevation_m"]})
            sites.append((site["name"], distance, scenario))
    rows = []
    for name, distance, scenario in sites:
        for offset in range(-request.days, request.days + 1):
            instant = base.landing_utc + timedelta(days=offset)
            if 1900 <= instant.year <= 2100:
                shifted = scenario.model_copy(update={"landing_utc": instant, "duration_hours": 24})
                rows.append(planning_row(shifted, name, distance, offset))
    candidates = {site["name"] for site in CATALOG if site["status"] == "candidate"}
    valid = [row for row in rows if row["score"] is not None and row["status"] in ("PASS", "MARGINAL")]
    date_options = [row for row in valid if row["distance_km"] == 0 and row["offset_days"] != 0]
    site_options = [row for row in valid if row["name"] in candidates and row["distance_km"] > 0 and row["offset_days"] == 0]

    def rank(row):
        return STATUS_ORDER[row["status"]], -row["score"], abs(row["offset_days"]), row["distance_km"]

    if 1900 <= (base.landing_utc - timedelta(days=30)).year and (base.landing_utc + timedelta(days=30)).year <= 2100:
        scenarios = {name: scenario for name, _, scenario in sites}
        for row in site_options:
            row["slip_proof_percent"] = slip_proof(ResilienceRequest(scenario=scenarios[row["name"]]))["score"]

    def site_rank(row):
        score = row.get("slip_proof_percent")
        return (-(score if score is not None else -1), *rank(row))

    return {"rows": rows, "date_options": sorted(date_options, key=rank)[:3],
            "site_options": sorted(site_options, key=site_rank)[:3]}
