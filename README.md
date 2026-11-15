# LunaSite

LunaSite compares lunar landing locations and times using NASA/JPL SPICE ephemerides and an LRO LOLA south-pole elevation model. It estimates sunlight, direct-to-Earth line of sight, and simultaneous visibility during mission windows.

![LunaSite planner, feasibility map, and Mission Replay](docs/lunasite-demo.gif)

[Open the local demo after starting LunaSite](http://127.0.0.1:8000/?mode=planner)

## Signature features

- **Feasibility map** screens the south pole by landing date and mission rules. Inspect 24, 48, or 72 hours of visibility and open a detailed tile at the selected spacing.
- **Slip Resilience** scores a site over a configurable delay window and shows sunlight, Earth visibility, and the first sampled failure.
- **Stand on the Moon** renders a local LOLA mesh with synchronized SPICE Sun and Earth geometry.
- **Mission Replay** compares three real landings with calculated visibility and date shifts. **Validation** compares model angles with JPL Horizons.
- **Explorer** offers a guided story and a 14-day rover challenge. **Demo** runs the offline walkthrough. In Planner mode, Alt+Left and Alt+Right shift the date by one day.

```mermaid
flowchart LR
  Browser[React dashboard] --> API[FastAPI]
  API --> Engine[Visibility and feasibility engine]
  Engine --> SPICE[JPL SPICE kernels]
  Engine --> Terrain[LOLA terrain]
  API --> Cache[Compressed feasibility tiles]
  API --> Assistant[Deterministic planning tools]
```

See [the feature guide](docs/SIGNATURE_FEATURES.md), [three-minute demo](DEMO.md) and [pitch outline](docs/PITCH.md).

## Data and AI use

The app computes every result from JPL ephemerides and LOLA terrain where covered. Its offline assistant understands common delay and site-search requests. Optional Anthropic wording requires both `ANTHROPIC_API_KEY` and `LUNASITE_ANTHROPIC_MODEL` in the server environment. The user opts in before the question and computed results are sent. Numeric cards always come from the local engine. Provider prose containing numbers or unsupported field references is discarded.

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

On a host with GNU Make, activate the virtual environment and run `make setup` once to install dependencies, prepare the NASA data, and build the dashboard. Then run `make dev`. For hot-reload development, run `python -m uvicorn backend.app.main:app --reload` and `npm --prefix frontend run dev` in separate terminals.

## Share a portable Windows copy

Send the generated `LunaSite-Windows-x64.zip`. The recipient extracts the entire ZIP, opens the LunaSite folder, runs `Start LunaSite.cmd`, and opens [the portable planner](http://127.0.0.1:8765). The archive includes its own Python runtime and science data and works offline.

To rebuild it, install the frontend dependencies, build the dashboard, and run the data preparation steps above. Download the official [Python 3.14.3 Windows x64 embeddable ZIP](https://www.python.org/ftp/python/3.14.3/python-3.14.3-embed-amd64.zip), then run the following with 64-bit Python 3.14 on Windows.

```powershell
python -m scripts.package_windows "C:\path\to\python-3.14.3-embed-amd64.zip"
```

The archive is written under `distribution`. The packaging command needs internet access to install the bundled Python dependencies.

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

For a free Render Web Service, choose Docker, use the repository root, and set `PORT=8000`, `LUNASITE_BUNDLE_DATA=1`, and `LUNASITE_GRID_WORKERS=1`. Set the health check to `/api/health`. The build includes the NASA datasets, hillshade, and the two demonstration overview grids. The running service can regenerate other grids as needed. Render's free service may sleep between visits, and any grids generated after startup can be lost when it restarts. [Render Docker setup](https://render.com/docs/docker) · [Free plan limits](https://render.com/docs/free)

Build using `docker build -t lunasite .`. Attach a persistent volume and prepare it with `docker run --rm -v lunasite-data:/datasets lunasite python -m scripts.fetch_data` and `docker run --rm -v lunasite-data:/datasets lunasite python -m scripts.precompute_hillshade`. Serve the resulting image with `docker run --rm -p 127.0.0.1:8000:8000 -v lunasite-data:/datasets lunasite`. Docker execution requires a host with Docker installed. The application serves both the static frontend and science API from the same origin. For external service, place it behind your TLS reverse proxy.

See [data provenance](DATA_SOURCES.md), [validation](VALIDATION.md), [model assumptions](MODEL_ASSUMPTIONS.md), [architecture](ARCHITECTURE.md), and the [live demo](DEMO.md).
