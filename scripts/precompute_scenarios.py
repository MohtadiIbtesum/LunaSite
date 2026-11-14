"""Save full reproducible scenarios for inspection or integration tooling."""
import argparse
import json
from pathlib import Path
import tempfile
import os

from backend.app.config import PROCESSED
from backend.app.scenarios import CATALOG, Scenario, run_scenario


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    choices = {site["id"]: site for site in CATALOG}
    parser.add_argument("--site", choices=choices, default="malapert")
    parser.add_argument("--landing", default="2028-08-05T00:00:00Z")
    args = parser.parse_args()
    site = choices[args.site]
    result = run_scenario(Scenario(
        latitude_deg=site["latitude_deg"], longitude_deg=site["longitude_deg"],
        elevation_m=site["elevation_m"], landing_utc=args.landing,
    ))
    directory = PROCESSED / "scenarios"
    directory.mkdir(parents=True, exist_ok=True)
    date = result["scenario"]["landing_utc"][:16].replace(":", "")
    output = directory / f"{args.site}-{date}.json"
    with tempfile.NamedTemporaryFile(dir=directory, mode="w", encoding="utf-8", delete=False) as stream:
        json.dump(result, stream, separators=(",", ":"), allow_nan=False)
    try:
        os.replace(stream.name, output)
    finally:
        Path(stream.name).unlink(missing_ok=True)
    print(output)


if __name__ == "__main__":
    main()
