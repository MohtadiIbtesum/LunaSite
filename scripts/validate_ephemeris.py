"""Compare LunaSite topocentric angles to JPL Horizons observer quantity 4."""
import csv
from datetime import datetime, timezone
from math import asin, cos, degrees, radians, sin
from urllib.parse import urlencode
from urllib.request import urlopen

from backend.app.ephemeris import positions

CASES = (
    ("Apollo 11", 0.67416, 23.47314, "2028-05-01"),
    ("de Gerlache", -88.48, -88.34, "2028-05-01"),
    ("Shackleton", -89.67, 129.78, "2031-10-15"),
)


def reference(target, latitude, longitude, day):
    params = {
        "COMMAND": target, "OBJ_DATA": "NO", "EPHEM_TYPE": "OBSERVER", "CENTER": "coord@301",
        "COORD_TYPE": "GEODETIC", "SITE_COORD": f"{longitude},{latitude},0",
        "START_TIME": f"{day} 00:00", "STOP_TIME": f"{day} 00:01", "STEP_SIZE": "1 m",
        "QUANTITIES": "4", "CSV_FORMAT": "YES", "EXTRA_PREC": "YES", "APPARENT": "AIRLESS",
    }
    query = urlencode({"format": "text", **{key: f"'{value}'" for key, value in params.items()}})
    with urlopen(f"https://ssd.jpl.nasa.gov/api/horizons.api?{query}", timeout=30) as response:
        body = response.read().decode()
    if "$$SOE" not in body:
        raise RuntimeError(body)
    fields = next(csv.reader(body.split("$$SOE", 1)[1].split("$$EOE", 1)[0].strip().splitlines()))
    return float(fields[-3]), float(fields[-2])


def separation(az1, el1, az2, el2):
    az1, el1, az2, el2 = map(radians, (az1, el1, az2, el2))
    h = sin((el1 - el2) / 2) ** 2 + cos(el1) * cos(el2) * sin((az1 - az2) / 2) ** 2
    return degrees(2 * asin(min(1, h ** 0.5)))


def main():
    maximum = 0.0
    print("site,date_utc,body,model_az_deg,model_el_deg,horizons_az_deg,horizons_el_deg,separation_deg")
    for name, lat, lon, day in CASES:
        sample, = positions([datetime.fromisoformat(day).replace(tzinfo=timezone.utc)], lat, lon, 0, 0)
        for key, target in (("sun", "10"), ("earth", "399")):
            model = sample[key]
            az, el = model["azimuth_deg"], model["elevation_deg"]
            ref_az, ref_el = reference(target, lat, lon, day)
            discrepancy = separation(az, el, ref_az, ref_el)
            maximum = max(maximum, discrepancy)
            print(f"{name},{day},{key},{az:.7f},{el:.7f},{ref_az:.7f},{ref_el:.7f},{discrepancy:.7f}")
    print(f"Maximum angular separation: {maximum:.7f} degrees")
    if maximum > 0.01:
        raise SystemExit("External comparison exceeded 0.01 degrees")


if __name__ == "__main__":
    main()
