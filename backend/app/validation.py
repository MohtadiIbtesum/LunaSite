import json
from datetime import datetime
from statistics import mean

from .config import ROOT
from .ephemeris import positions

ELEVATION_THRESHOLD_DEG = 0.001
AZIMUTH_THRESHOLD_DEG = 0.001


def reference_comparison():
    reference = json.loads((ROOT / "data/catalog/horizons.json").read_text(encoding="utf-8"))
    rows = []
    for row in reference:
        sample, = positions([datetime.fromisoformat(row["utc"])], row["lat"], row["lon"], 0, 0)
        position = sample[row["body"]]
        az, el = position["azimuth_deg"], position["elevation_deg"]
        rows.append({**row, "model_az": az, "model_el": el,
                     "az_error": abs((az - row["az"] + 180) % 360 - 180), "el_error": abs(el - row["el"])})
    maxima = {axis: max(row[axis + "_error"] for row in rows) for axis in ("az", "el")}
    return {"rows": rows, "max": maxima, "mean": {axis: mean(row[axis + "_error"] for row in rows) for axis in maxima},
            "threshold": {"az": AZIMUTH_THRESHOLD_DEG, "el": ELEVATION_THRESHOLD_DEG},
            "pass": maxima["az"] <= AZIMUTH_THRESHOLD_DEG and maxima["el"] <= ELEVATION_THRESHOLD_DEG}
