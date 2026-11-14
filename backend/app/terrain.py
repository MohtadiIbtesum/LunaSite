from dataclasses import dataclass
from functools import lru_cache
from math import acos, degrees

import numpy as np

from .config import DEM_NAME, MOON_RADIUS_KM, RAW

DEM = RAW / DEM_NAME
RADIUS_M = MOON_RADIUS_KM * 1000
RANGE_M = 100_000
POLAR_LIMIT = -80


@dataclass(frozen=True)
class Horizon:
    elevation_m: float | None
    angles_deg: tuple[float | None, ...]
    range_m: int = RANGE_M

    @property
    def complete(self):
        return bool(self.angles_deg) and all(value is not None for value in self.angles_deg)


def sphere_horizon(height_m):
    return -degrees(acos(RADIUS_M / (RADIUS_M + height_m)))


def obstruction_angle(distance_m, terrain_m, observer_m):
    central_angle = distance_m / RADIUS_M
    radius = RADIUS_M + terrain_m
    # Stable subtraction even very close to the observer.
    up = terrain_m - observer_m - 2 * radius * np.sin(central_angle / 2) ** 2
    return np.degrees(np.arctan2(up, radius * np.sin(central_angle)))


def lola_coordinates(latitude_deg, longitude_deg):
    latitude, longitude = np.radians(latitude_deg), np.radians(longitude_deg)
    radius = 2 * RADIUS_M * np.tan((np.pi / 2 + latitude) / 2)
    return radius * np.sin(longitude), radius * np.cos(longitude)


def destinations(latitude_deg, longitude_deg, azimuth_deg, distances_m):
    from .geometry import local_axes

    east, north, up = np.asarray(local_axes(latitude_deg, longitude_deg))
    bearing = np.radians(azimuth_deg)
    tangents = np.sin(bearing)[..., None] * east + np.cos(bearing)[..., None] * north
    angle = distances_m / RADIUS_M
    vectors = np.cos(angle)[..., None] * up + np.sin(angle)[..., None] * tangents
    x, y, z = np.moveaxis(vectors, -1, 0)
    return np.degrees(np.arctan2(z, np.hypot(x, y))), np.degrees(np.arctan2(y, x))


def sample(raster, x, y, valid):
    from rasterio.windows import Window

    col, row = (~raster.transform) @ (x, y)
    col = col - 0.5
    row = row - 0.5
    left, top = np.floor(col).astype(int), np.floor(row).astype(int)
    valid = valid & (left >= 0) & (left + 1 < raster.width) & (top >= 0) & (top + 1 < raster.height)
    result = np.full(np.shape(col), np.nan)
    if not np.any(valid):
        return result
    l, t = int(left[valid].min()), int(top[valid].min())
    width, height = int(left[valid].max()) - l + 2, int(top[valid].max()) - t + 2
    grid = raster.read(1, window=Window(l, t, width, height), masked=True).astype("float32").filled(np.nan)
    i, j = top[valid] - t, left[valid] - l
    dx, dy = col[valid] - left[valid], row[valid] - top[valid]
    result[valid] = (
        grid[i, j] * (1 - dx) * (1 - dy) + grid[i, j + 1] * dx * (1 - dy)
        + grid[i + 1, j] * (1 - dx) * dy + grid[i + 1, j + 1] * dx * dy
    )
    return result


@lru_cache(maxsize=128)
def _horizons(latitude, longitude, heights, path, signature):
    import rasterio
    from pyproj import CRS, Transformer

    with rasterio.open(path) as raster:
        geographic = CRS.from_proj4(f"+proj=longlat +R={RADIUS_M}")
        converter = Transformer.from_crs(geographic, raster.crs, always_xy=True)
        x, y = converter.transform([longitude], [latitude])
        elevation = sample(raster, np.asarray(x), np.asarray(y), np.asarray([True]))[0]
        if not np.isfinite(elevation):
            return tuple(Horizon(None, ()) for _ in heights)
        distances = np.arange(40, RANGE_M + 1, 40)
        bearings = np.arange(360)[:, None]
        lat, lon = destinations(latitude, longitude, bearings, distances)
        x, y = converter.transform(lon, lat)
        ray_heights = sample(raster, x, y, lat <= POLAR_LIMIT)
        masks = []
        for height in heights:
            angles = obstruction_angle(distances, ray_heights, elevation + height).max(axis=1)
            horizon = tuple(
                max(float(value), sphere_horizon(height)) if np.isfinite(value) else None
                for value in angles
            )
            masks.append(Horizon(float(elevation), horizon))
        return tuple(masks)


def horizons(latitude, longitude, *heights):
    if latitude > POLAR_LIMIT or not DEM.is_file():
        return tuple(Horizon(None, ()) for _ in heights)
    stat = DEM.stat()
    return _horizons(latitude, longitude, heights, DEM, (stat.st_size, stat.st_mtime_ns))


def interpolate_horizon(angles, azimuth):
    if not angles:
        return None
    index = (azimuth % 360) * len(angles) / 360
    left = int(index)
    a, b = angles[left], angles[(left + 1) % len(angles)]
    fraction = index - left
    if a is None or fraction == 0:
        return a
    if b is None:
        return None
    return a + (b - a) * fraction
