from dataclasses import dataclass


@dataclass(frozen=True)
class Rules:
    continuous_sun_hours: float = 8
    dte_hours: float = 6
    critical_sun_deg: float = 5
    critical_hours: float = 2
    marginal_fraction: float = 0.1


PRESETS = {
    "lander": Rules(),
    "rover": Rules(12, 8, 5, 4),
    "relay": Rules(dte_hours=0),
}


def evaluate(rules, sun_24h, earth_24h, critical_elevation):
    checks = [
        ("Continuous sunlight from landing", sun_24h and sun_24h["initial_hours"], rules.continuous_sun_hours, "h"),
        ("Earth center visible in first 24 hours", earth_24h and earth_24h["total_hours"], rules.dte_hours, "h"),
        ("Minimum Sun elevation during critical operations", critical_elevation, rules.critical_sun_deg, "°"),
        ("Terrain-clear sunlight throughout critical operations", sun_24h and sun_24h["initial_hours"], rules.critical_hours, "h"),
    ]
    results = []
    for name, actual, required, unit in checks:
        if required == 0:
            continue
        if actual is None:
            status = "INSUFFICIENT DATA"
        elif actual >= required:
            status = "PASS"
        elif actual >= required * (1 - rules.marginal_fraction):
            status = "MARGINAL"
        else:
            status = "FAIL"
        results.append({"name": name, "actual": actual, "required": required, "unit": unit, "status": status})
    for status in ("INSUFFICIENT DATA", "FAIL", "MARGINAL"):
        matched = [item for item in results if item["status"] == status]
        if matched:
            limiting = min(matched, key=lambda item: 0 if item["actual"] is None else item["actual"] / item["required"])
            return {"status": status, "rules": results, "limiting_factor": limiting["name"]}
    return {"status": "PASS", "rules": results, "limiting_factor": None}
