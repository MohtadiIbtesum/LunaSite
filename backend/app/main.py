from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .config import PROCESSED, ROOT
from .ephemeris import EphemerisUnavailable, missing_kernels
from .scenarios import CATALOG, MODEL, Scenario, run_scenario
from .terrain import DEM
from .planning import SlipRequest, launch_slip
from .polar_grid import GridRequest, jobs
from .resilience import ResilienceRequest, slip_proof
from .replays import REPLAYS, replay_predictions
from .validation import reference_comparison
from .surface import SurfaceRequest, local_mesh
from .assistant import Clarify, Question, answer, provider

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


@app.get("/api/planning-assistant")
def assistant_status():
    return {"anthropic_available": provider() is not None}


@app.post("/api/planning-assistant")
def planning_assistant(question: Question):
    try:
        return answer(question)
    except Clarify as error:
        raise HTTPException(422, str(error)) from error
    except EphemerisUnavailable as error:
        raise HTTPException(503, str(error)) from error


@app.post("/api/surface-mesh")
def surface_mesh(request: SurfaceRequest):
    try:
        return local_mesh(request)
    except FileNotFoundError as error:
        raise HTTPException(503, "The surface view requires the LOLA DEM.") from error
    except ValueError as error:
        raise HTTPException(422, str(error)) from error


@app.get("/api/backtests")
def backtests():
    return REPLAYS


@app.get("/api/backtests/{mission_id}")
def replay(mission_id: str):
    mission = next((item for item in REPLAYS if item["id"] == mission_id), None)
    if mission is None:
        raise HTTPException(404, "Mission replay not found.")
    try:
        return replay_predictions(mission)
    except EphemerisUnavailable as error:
        raise HTTPException(503, str(error)) from error


@app.get("/api/validation")
def validation():
    try:
        return reference_comparison()
    except EphemerisUnavailable as error:
        raise HTTPException(503, str(error)) from error


@app.post("/api/slip-resilience")
def resilience(request: ResilienceRequest):
    try:
        return slip_proof(request)
    except EphemerisUnavailable as error:
        raise HTTPException(503, str(error)) from error


@app.post("/api/feasibility-grid")
def start_grid(request: GridRequest):
    try:
        return jobs.start(request)
    except FileNotFoundError as error:
        raise HTTPException(503, str(error)) from error
    except ValueError as error:
        raise HTTPException(422, str(error)) from error
    except OverflowError as error:
        raise HTTPException(429, str(error)) from error


@app.get("/api/feasibility-grid/{key}")
def grid_status(key: str):
    if len(key) != 32 or any(character not in "0123456789abcdef" for character in key):
        raise HTTPException(404, "Grid calculation not found.")
    result = jobs.status(key)
    if result is None:
        raise HTTPException(404, "Grid calculation not found.")
    return result


@app.get("/api/south-pole.png")
def south_pole_map():
    path = PROCESSED / "south-pole.png"
    if not path.is_file():
        raise HTTPException(404, "Run the local hillshade preprocessing script.")
    return FileResponse(path)


def mount_frontend():
    dist = ROOT / "frontend/dist"
    if (dist / "index.html").is_file():
        def page():
            return FileResponse(dist / "index.html")
        app.add_api_route("/backtests", page, include_in_schema=False)
        app.add_api_route("/validation", page, include_in_schema=False)
        app.mount("/", StaticFiles(directory=dist, html=True), name="frontend")
