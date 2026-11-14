from datetime import timezone
from functools import lru_cache
from math import degrees
from threading import RLock

from .config import FRAME, KERNEL_NAMES, RAW
from .geometry import horizontal, local_axes, surface_position

SPICE_LOCK = RLock()
_loaded = False
BODIES = {"sun": ("SUN", 695700.0), "earth": ("EARTH", 6371.0)}


class EphemerisUnavailable(RuntimeError):
    pass


def missing_kernels():
    return [name for name in KERNEL_NAMES if not (RAW / name).is_file()]


@lru_cache(maxsize=8192)
def earth_phase(et):
    import spiceypy as spice
    return degrees(spice.phaseq(et, "EARTH", "SUN", "MOON", "CN+S"))


def positions(times, latitude_deg, longitude_deg, sun_height_m, earth_height_m):
    global _loaded
    with SPICE_LOCK:
        missing = missing_kernels()
        if missing:
            raise EphemerisUnavailable("Missing SPICE kernels: " + ", ".join(missing))
        import spiceypy as spice
        from spiceypy.utils.exceptions import SpiceyError

        axes = local_axes(latitude_deg, longitude_deg)
        heights = {"sun": sun_height_m, "earth": earth_height_m}
        observers = {
            body: surface_position(latitude_deg, longitude_deg, height)
            for body, height in heights.items()
        }
        records = []
        try:
            if not _loaded:
                for name in KERNEL_NAMES:
                    spice.furnsh(str(RAW / name))
                _loaded = True
            for instant in times:
                utc = instant.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")
                et = spice.str2et(utc)
                record = {}
                for body, (target, radius) in BODIES.items():
                    state, _ = spice.spkcpo(
                        target, et, FRAME, "OBSERVER", "CN+S", observers[body], "MOON", FRAME
                    )
                    record[body] = horizontal(state[:3], axes, radius)
                record["earth"]["phase_angle_deg"] = earth_phase(et)
                records.append(record)
        except SpiceyError as error:
            if not _loaded:
                spice.kclear()
            raise EphemerisUnavailable("SPICE rejected the kernels or requested epoch.") from error
        return records
