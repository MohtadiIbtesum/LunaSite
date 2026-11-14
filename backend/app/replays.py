import json
from datetime import timedelta

from .config import ROOT
from .scenarios import Scenario, run_scenario, utc

REPLAYS = json.loads((ROOT / "data/catalog/backtests.json").read_text(encoding="utf-8"))


def replay_predictions(mission):
    base = Scenario(latitude_deg=mission["latitude_deg"], longitude_deg=mission["longitude_deg"],
                    elevation_m=mission["elevation_m"], landing_utc=mission["landing_utc"],
                    duration_hours=720, step_minutes=30)
    output = []
    for days in (0, 5, 10, 20):
        scenario = base.model_copy(update={"landing_utc": base.landing_utc + timedelta(days=days),
                                          "duration_hours": 720 if days == 0 else 72})
        result = run_scenario(scenario)
        basis = "terrain" if result["terrain_coverage"] == "complete" else "geometric"
        first = result["samples"][0]
        measures = result["metrics"][basis]
        limits = result["intervals"][basis]
        def set_time(body):
            maximum = scenario.duration_hours * 3600
            return next((item["end_utc"] for item in limits[body] or [] if item["end_seconds"] < maximum), None)
        output.append({
            "days": days, "landing_utc": utc(scenario.landing_utc), "basis": basis,
            "sun_deg": first["sun"]["elevation_deg"], "earth_deg": first["earth"]["elevation_deg"],
            "sunset_utc": set_time("sun"), "earthset_utc": set_time("earth"),
            "sun_h": measures["sun"]["first_24h"]["total_hours"],
            "earth_h": measures["earth"]["first_24h"]["total_hours"], "verdict": result["verdict"]["status"],
        })
    return {"mission": mission, "nominal": run_scenario(base), "predictions": output}
