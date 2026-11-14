from datetime import datetime, timezone
import json

from backend.app.ephemeris import positions

if __name__ == "__main__":
    result, = positions([datetime(2028, 5, 1, tzinfo=timezone.utc)], 0.67416, 23.47314, 0, 0)
    assert 0.25 < result["sun"]["angular_radius_deg"] < 0.29
    assert 0.86 < result["earth"]["angular_radius_deg"] < 1.08
    assert result["earth"]["elevation_deg"] > 50
    print(json.dumps(result, indent=2))
