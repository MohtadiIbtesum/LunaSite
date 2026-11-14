"""Sample terrain in a local east/north tangent frame for rendering."""
from functools import lru_cache
import numpy as np
from pydantic import BaseModel, Field

from .terrain import DEM, POLAR_LIMIT, RADIUS_M, destinations, sample


class SurfaceRequest(BaseModel):
    latitude_deg: float = Field(ge=-90, le=POLAR_LIMIT)
    longitude_deg: float = Field(ge=-180, le=180)
    low_detail: bool = False


@lru_cache(maxsize=12)
def _mesh(lat, lon, low_detail, version):
    import rasterio
    from pyproj import CRS, Transformer

    # Denser near the observer and sparser toward the 24 km edge.
    axis = np.linspace(-1, 1, 65 if low_detail else 161)
    axis = np.sign(axis) * np.abs(axis) ** 2 * 24_000
    east, north = np.meshgrid(axis, axis)
    distance = np.hypot(east, north)
    bearing = np.degrees(np.arctan2(east, north))
    latitude, longitude = destinations(lat, lon, bearing, distance)
    with rasterio.open(DEM) as raster:
        geographic = CRS.from_proj4(f"+proj=longlat +R={RADIUS_M}")
        converter = Transformer.from_crs(geographic, raster.crs, always_xy=True)
        x, y = converter.transform(longitude, latitude)
        terrain = sample(raster, x, y, latitude <= POLAR_LIMIT)
    middle = len(axis) // 2
    ground = float(terrain[middle, middle])
    if not np.isfinite(ground):
        raise ValueError("LOLA terrain is unavailable at the selected point.")
    angle = distance / RADIUS_M
    local_height = terrain - ground - 2 * (RADIUS_M + terrain) * np.sin(angle / 2) ** 2
    horizontal = np.divide((RADIUS_M + terrain) * np.sin(angle), distance,
                           out=np.ones_like(distance), where=distance != 0)
    vertices = np.stack((east * horizontal, local_height, -north * horizontal), axis=-1)
    return {"side": len(axis), "ground_m": ground, "radius_km": 24,
            "vertices": [list(map(float, point)) if np.isfinite(point).all() else None for point in vertices.reshape(-1, 3)]}


def local_mesh(spec):
    stat = DEM.stat()
    return _mesh(spec.latitude_deg, spec.longitude_deg, spec.low_detail, (stat.st_mtime_ns, stat.st_size))
