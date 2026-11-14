# Validation

Run `python -m pytest backend/tests -q`, `python -m scripts.smoke_ephemeris`, and `python -m scripts.validate_ephemeris` from the root after preparing the datasets. Geometry and terrain unit tests include controlled numerical fixtures. The real-data tests use the downloaded LOLA grid and JPL kernels.

## JPL Horizons comparison

Executed on 14 November 2026 with Windows, Python 3.14.3 and SpiceyPy 8.4.0. Horizons observer quantity 4 used airless apparent azimuth and elevation, lunar coordinate observer `coord@301`, east-positive longitude, and zero site height. SPICE used DE440s, the DE440 orientation kernel, the DE421-aligned Mean Earth frame and converged reception light time plus stellar aberration.

| Site and UTC date at 00:00 | Body | LunaSite azimuth / elevation (°) | Horizons azimuth / elevation (°) | Separation (°) |
| --- | --- | --- | --- | --- |
| Apollo 11, 2028-05-01 | Sun | 88.6373179 / 13.5833317 | 88.6373179 / 13.5833318 | 0.0000000 |
| Apollo 11, 2028-05-01 | Earth | 268.7834365 / 62.1721520 | 268.7834366 / 62.1721523 | 0.0000003 |
| de Gerlache, 2028-05-01 | Sun | 188.2500319 / −2.9877968 | 188.2500319 / −2.9877968 | 0.0000000 |
| de Gerlache, 2028-05-01 | Earth | 84.1175573 / −0.1417511 | 84.1175576 / −0.1417512 | 0.0000003 |
| Shackleton, 2031-10-15 | Sun | 62.0353929 / 0.9206796 | 62.0353929 / 0.9206796 | 0.0000000 |
| Shackleton, 2031-10-15 | Earth | 225.7066433 / −5.2447390 | 225.7066438 / −5.2447390 | 0.0000005 |

Maximum observed separation was 0.0000005° across these six checks. A printed zero is below output precision. These checks isolate ephemeris and local geometry. Independent terrain and illumination validation remains open.

## Local release checks

- Pytest passed 13 tests, including real-terrain and API tests. Starlette emitted a TestClient HTTP library deprecation warning.
- ESLint and Vite TypeScript checking passed. Vitest passed four tests. The Vite production build succeeded.
- Playwright in Microsoft Edge passed the end-to-end planner walk-through, including the map, time shift, comparison, heatmap, JSON and PNG downloads, share URL and 390 px layout.
- Malapert Massif on 2028-08-05 at 00:00 UTC produced 24.0 h sunlight, 24.0 h Earth-center visibility and 24.0 Golden Hours in its first day. The verdict was marginal because of the critical minimum Sun elevation. A 14-day slip produced 0.0 h for all three and failed the rules.
- One in-process timing run on Windows measured 1.31 s for the first Malapert scenario, 0.45 ms for a cached repeat, 10.35 ms for a new date reusing the terrain masks, and 14.78 s for the 290-scenario launch-slip batch. Browser timing targets remain unmeasured.
- Docker runtime and GitHub Actions execution remain unverified on this host.

## Automated regression gate

`python -m pytest backend/tests/test_horizons.py -q` recomputes all six checks locally against stored Horizons angles. The azimuth maximum and mean are 0.0000004688° and 0.0000001524°. The elevation maximum and mean are 0.0000002907° and 0.0000000845°. CI fails when either maximum exceeds 0.001° or when the kernels are missing. The tolerance leaves room for modest numerical and toolkit differences while detecting significant frame or geometry changes. The fixture uses the archived reference angles above. Use the live comparison script to query Horizons independently.

The computed comparison is visible at `/validation`. See the [error plot](notebooks/horizons-errors.svg) and the [historical replay sources](docs/BACKTESTS.md).

## Signature feature verification

The real-data tests cover grid serialization and computation, boundary coordinates, Slip-Proof Score extremes, and invalid assistant output. Edge browser coverage includes the polar tile and pin action, WebGL and panorama fallback, the local-only walkthrough, the rover challenge and deterministic assistant queries. A single Playwright interaction on a warmed overview measured about 37 ms for a layer selection and DOM inspection. One cached local API request returned 113 overview cells in 17.1 ms. Uncached tile builds are asynchronous and can take tens of seconds. The 500 ms date-and-rules target has not been demonstrated for all configurations.

The Anthropic adapter was exercised with mock responses for schema validation and wording fallback. Live credentialed operation is unverified. No external network calls are needed by the deterministic assistant or demo after local data setup.
