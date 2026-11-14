"""Create a 640-pixel analytical hillshade on a fixed south-polar grid."""
import os
import tempfile

import numpy as np
import rasterio
from rasterio.crs import CRS
from rasterio.transform import from_bounds
from rasterio.warp import Resampling, reproject

from backend.app.config import PROCESSED
from backend.app.terrain import DEM, POLAR_LIMIT, RADIUS_M, lola_coordinates

SIZE = 640
EXTENT_M = round(float(lola_coordinates(POLAR_LIMIT, 90)[0]))


def main():
    output = PROCESSED / "south-pole.png"
    if output.is_file() and output.stat().st_mtime >= max(DEM.stat().st_mtime, os.stat(__file__).st_mtime):
        print(f"Cached {output}")
        return
    transform = from_bounds(-EXTENT_M, -EXTENT_M, EXTENT_M, EXTENT_M, SIZE, SIZE)
    crs = CRS.from_string(f"+proj=stere +lat_0=-90 +lon_0=0 +k=1 +R={RADIUS_M} +units=m")
    elevation = np.full((SIZE, SIZE), np.nan, dtype="float32")
    with rasterio.open(DEM) as dataset:
        reproject(rasterio.band(dataset, 1), elevation, dst_transform=transform, dst_crs=crs,
                  dst_nodata=np.nan, resampling=Resampling.average)
    dy, dx = np.gradient(elevation, 2 * EXTENT_M / SIZE)
    light = (0.7071 + 0.5 * (dy - dx)) / np.sqrt(1 + dx * dx + dy * dy)
    y, x = np.mgrid[:SIZE, :SIZE] + 0.5 - SIZE / 2
    inside = x*x + y*y <= (SIZE / 2) ** 2
    shade = np.clip(28 + 190 * np.nan_to_num(light), 22, 220).astype("uint8")
    rgba = [shade, shade, shade, np.where(inside & np.isfinite(light), 255, 0).astype("uint8")]
    PROCESSED.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=PROCESSED, suffix=".png", delete=False) as stream:
        temporary = stream.name
    try:
        with rasterio.open(temporary, "w", driver="PNG", width=SIZE, height=SIZE, count=4, dtype="uint8") as dataset:
            dataset.write(np.asarray(rgba))
        os.replace(temporary, output)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)
    print(output)


if __name__ == "__main__":
    main()
