# Signature features

The existing planner supplies topocentric SPICE positions, LOLA horizon masking, visibility windows, mission rules, site comparisons, launch-slip analysis and exports. The addendum adds a date-first map, a delay-robustness score, historical replays and validation, a first-person view, and new ways to explore the results.

| Order | Work | Initial state |
| --- | --- | --- |
| A | Polar feasibility grid, tiled outputs, date and rule controls, inspect and pin cells | Implemented with regional overview and on-demand detail tiles |
| B | Slip-Proof scoring, survival curve, map layer and ranking | Implemented for site, comparison and map |
| D | Mission Replay and reproducible Horizons validation | Implemented for three missions and six Horizons checks |
| C | First-person terrain scene | Implemented with LOLA mesh, SPICE phase and 2D fallback |
| Demo | Captioned offline walkthrough with pause, skip and loop | Implemented |
| F | Planner and Explorer modes, guided story and rover challenge | Implemented with persisted mode and an educational power model |
| E | Deterministic planning assistant and optional Anthropic language layer | Implemented with schema validation and numeric output guards |

## Feasibility grid

Open **Explore the feasibility map** above the landing planner. The overview samples 50 km grid centers across the polar cap. Select a cell and open an 8×8 detail tile at 0.5–5 km spacing. Terrain verdicts only use locations with sufficient 100 km horizon coverage. The map distinguishes missing coverage with hatching.

The backend computes each center with the site's existing horizon, SPICE and rules engines. Cached results use compressed NumPy tiles. Warm browser layer changes reuse the loaded grid. The browser and API reuse cached dates and rule configurations. A new date, setting or detail tile starts a bounded background calculation unless it has been precomputed.

Precompute the demonstration overview with `python -m scripts.precompute_grid`. The command accepts `--start`, `--days` and `--step-hours`, or `--tile EAST NORTH --spacing 1` for a detail tile. Store outputs in the local data cache rather than Git. The all-date 2026–2035 dense grid is not shipped. An interactive uncached tile can take longer than 500 ms.
