from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .config import PROCESSED, ROOT
from .ephemeris import EphemerisUnavailable, missing_kernels
from .scenarios import CATALOG, MODEL, Scenario, run_scenario
from .terrain import DEM
from .planning import SlipRequest, launch_slip

app = FastAPI(title="LunaSite", version="0.1.0")


@app.get("/api/health")
def health():
    return {"service": "LunaSite", "model": MODEL}


@app.get("/api/sites")
def sites():
    return CATALOG


@app.get("/api/datasets/status")
def data_status():
    return {
        "missing_kernels": missing_kernels(),
        "dem_available": DEM.is_file(),
        "hillshade_available": (PROCESSED / "south-pole.png").is_file(),
    }


@app.post("/api/timeseries")
def timeseries(request: Scenario):
    try:
        return run_scenario(request)
    except EphemerisUnavailable as error:
        raise HTTPException(503, str(error)) from error


@app.post("/api/launch-slip")
def slip(request: SlipRequest):
    try:
        return launch_slip(request)
    except EphemerisUnavailable as error:
        raise HTTPException(503, str(error)) from error


@app.get("/api/south-pole.png")
def south_pole_map():
    path = PROCESSED / "south-pole.png"
    if not path.is_file():
        raise HTTPException(404, "Run the local hillshade preprocessing script.")
    return FileResponse(path)


def mount_frontend():
    dist = ROOT / "frontend/dist"
    if (dist / "index.html").is_file():
        app.mount("/", StaticFiles(directory=dist, html=True), name="frontend")
