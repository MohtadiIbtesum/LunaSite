"""Precompute cached polar overview or detail tiles for an inclusive UTC range."""
import argparse
from datetime import date, datetime, time, timedelta, timezone

from backend.app.polar_grid import CACHE, GridRequest, compute, fingerprint, save_tile, standardized
from backend.app.scenarios import Scenario


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--start", type=date.fromisoformat, default=date(2028, 8, 5))
    parser.add_argument("--days", type=int, default=1)
    parser.add_argument("--step-hours", type=int, choices=(6, 24), default=24)
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--tile", nargs=2, type=int)
    parser.add_argument("--spacing", type=float, choices=(0.5, 1, 2, 3, 4, 5), default=1)
    parser.add_argument("--resilience", action="store_true")
    args = parser.parse_args()
    if args.days < 1 or args.workers < 1:
        parser.error("days and workers must be positive")
    for hour in range(0, args.days * 24, args.step_hours):
        landing = datetime.combine(args.start, time(), timezone.utc) + timedelta(hours=hour)
        scenario = Scenario(latitude_deg=-90, longitude_deg=0, landing_utc=landing)
        query = standardized(GridRequest(scenario=scenario, tile=args.tile, spacing_km=args.spacing, include_resilience=args.resilience))
        destination = CACHE / f"{fingerprint(query)}.npz"
        if not destination.is_file():
            save_tile(destination, compute(query, workers=args.workers))
        print(f"{landing.isoformat()} {destination.name}", flush=True)


if __name__ == "__main__":
    main()
