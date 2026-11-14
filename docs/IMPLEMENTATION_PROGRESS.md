# Implementation progress

| Milestone | Status | Evidence |
| --- | --- | --- |
| M0 · Foundation | Complete | Git, React and FastAPI setup, real SPICE smoke test |
| M1 · Science engine | Complete for P0 | Coordinate transforms, horizon masks, disk visibility, time-window metrics, terrain-backed mission rules |
| M2 · Data and API | Complete for P0 | NASA acquisition, checksums and caching, sourced catalog, map and scenario preprocessing, API integration |
| M3 · Dashboard | Complete for P0 | Custom coordinates, site search, polar map, local sky, timeline and playback, desktop and mobile workflow |
| M4 · Planning | Complete for P0 | Four-scenario comparison, date duplication, launch-slip heatmap, alternatives and real-data browser walkthrough |
| M5 · Advanced features | Partial | Guide, scenario URLs, CSV, JSON, sky PNG and browser print support. 3D and illumination maps pending. |
| M6 · Hardening | Partial | Production build, Horizons comparison, tests, docs, Docker recipe and CI configuration. Container execution, hosted deployment, browser performance profiling and independent terrain validation pending. One local backend timing run is recorded in VALIDATION.md. |

The demo uses the Malapert Massif study point. Scientific cache content and generated outputs are excluded from Git. See [validation](../VALIDATION.md) and [remaining work](../FUTURE_WORK.md).
