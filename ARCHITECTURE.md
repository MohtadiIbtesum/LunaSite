# Architecture

React and TypeScript render the dashboard, polar map and analytical charts. Requests to the versioned FastAPI model use compact JSON contracts and a same-origin API. Vite proxies API calls during development. The production ASGI entry point mounts the built frontend.

The data pipeline verifies and caches official NAIF kernels and the LOLA GeoTIFF. Rasterio prepares the map hillshade. PyProj converts lunar geographic coordinates to the raster CRS. The horizon cache is keyed by site, observer heights and DEM signature. SPICE access is serialized around its process-global kernel pool. A bounded in-memory cache reuses evaluated scenarios. The batch launch-slip endpoint reuses horizon geometry for each date.

The `precompute_scenarios` script writes standalone scenario JSON for inspection. The interactive demo needs the local Python service and cache. Docker packages the compiled frontend and FastAPI with a mounted persistent data directory.
