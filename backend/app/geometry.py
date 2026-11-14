from math import asin, atan2, cos, degrees, hypot, radians, sin

from .config import MOON_RADIUS_KM


def local_axes(latitude_deg, longitude_deg):
    lat, lon = map(radians, (latitude_deg, longitude_deg))
    return (
        (-sin(lon), cos(lon), 0.0),
        (-sin(lat) * cos(lon), -sin(lat) * sin(lon), cos(lat)),
        (cos(lat) * cos(lon), cos(lat) * sin(lon), sin(lat)),
    )


def surface_position(latitude_deg, longitude_deg, height_m):
    up = local_axes(latitude_deg, longitude_deg)[2]
    return tuple(component * (MOON_RADIUS_KM + height_m / 1000) for component in up)


def horizontal(position, axes, radius_km):
    east, north, up = (sum(a * b for a, b in zip(position, axis)) for axis in axes)
    distance = hypot(east, north, up)
    return {
        "azimuth_deg": degrees(atan2(east, north)) % 360,
        "elevation_deg": degrees(atan2(up, hypot(east, north))),
        "distance_km": distance,
        "angular_radius_deg": degrees(asin(radius_km / distance)),
    }


def distance_km(lat1, lon1, lat2, lon2):
    lat1, lon1, lat2, lon2 = map(radians, (lat1, lon1, lat2, lon2))
    h = sin((lat2 - lat1) / 2) ** 2 + cos(lat1) * cos(lat2) * sin((lon2 - lon1) / 2) ** 2
    return 2 * MOON_RADIUS_KM * asin(min(1.0, h ** 0.5))
