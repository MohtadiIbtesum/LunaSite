# LunaSite

LunaSite compares lunar landing locations and times using NASA/JPL SPICE ephemerides and an LRO LOLA south-pole elevation model. It estimates sunlight, direct-to-Earth line of sight, and simultaneous visibility during mission windows.

## Start on Windows

From the repository root in PowerShell, use Python 3.14 and Node 24.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements-dev.txt
npm.cmd --prefix frontend ci
.\.venv\Scripts\python.exe -m scripts.fetch_data
.\.venv\Scripts\python.exe -m scripts.precompute_hillshade
npm.cmd --prefix frontend run build
.\.venv\Scripts\python.exe -m uvicorn backend.app.server:app --port 8000
```

Open [the local planner](http://127.0.0.1:8000). The default Malapert Massif study point uses 2028-08-05 00:00 UTC. The first data run downloads about 235 MB. Use the comparison panel to export JSON, CSV, a local-sky PNG, or a browser print report. The cache supports subsequent local runs without external scientific APIs.

On a host with GNU Make, activate the virtual environment and run `make data`, `make test`, and `make dev`. For hot-reload development, run `python -m uvicorn backend.app.main:app --reload` and `npm --prefix frontend run dev` in separate terminals.

## Rebuild and verify the data

```text
python -m scripts.fetch_data
python -m scripts.precompute_hillshade
python -m scripts.precompute_scenarios --site malapert --landing 2028-08-05T00:00:00Z
python -m scripts.smoke_ephemeris
python -m scripts.validate_ephemeris
```

The generated scenario JSON is a reproducible export. The dashboard computes active scenarios through FastAPI. The separate Horizons comparison requires internet access.

## Tests

```text
python -m pytest backend/tests -q
npm --prefix frontend run lint
npm --prefix frontend run test
npm --prefix frontend run build
```

For the real-data browser workflow, build the frontend and prepare the cache first. Install Playwright Chromium with `npx playwright install chromium` inside `frontend`, or set `LUNASITE_BROWSER=msedge` when Edge is installed. Set `LUNASITE_PYTHON` to the absolute virtual-environment Python path and run `npx playwright test` from `frontend`.

## Deploy with Docker

Build using `docker build -t lunasite .`. Attach a persistent volume and prepare it with `docker run --rm -v lunasite-data:/datasets lunasite python -m scripts.fetch_data` and `docker run --rm -v lunasite-data:/datasets lunasite python -m scripts.precompute_hillshade`. Serve the resulting image with `docker run --rm -p 127.0.0.1:8000:8000 -v lunasite-data:/datasets lunasite`. Docker execution requires a host with Docker installed. The application serves both the static frontend and science API from the same origin. For external service, place it behind your TLS reverse proxy.

See [data provenance](DATA_SOURCES.md), [validation](VALIDATION.md), [model assumptions](MODEL_ASSUMPTIONS.md), [architecture](ARCHITECTURE.md), and the [live demo](DEMO.md).
