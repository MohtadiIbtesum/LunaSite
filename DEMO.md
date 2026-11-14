# Three-minute LunaSite demo

- **0:00–0:30.** Open LunaSite and select **Demo**. The map opens on 2028-07-21 UTC. Explain the difference between the regional overview and the detailed 1 km tiles.
- **0:30–1:15.** Compare de Gerlache Rim and Connecting Ridge on the same date. Show the Connecting Ridge terrain view. Its first day is sunlit, but the model shows no direct Earth visibility.
- **1:15–2:10.** Show Slip Resilience. Change the date or inspect the curve for shifts. On the independent Malapert example of 2028-08-05, the first day has 24 Golden Hours. Shift the nominal landing by 14 days to see the cliff.
- **2:10–3:00.** Open the Apollo 17 replay and its +5, +10 and +20 day counterfactuals. Open Horizons validation and explain that it checks angles independently of the terrain model.

The timed browser walkthrough covers five stops in approximately 115 seconds. Choose **Pause** to explain a result and **Kiosk loop** to repeat it. Prepare the NASA datasets and cache the demo grid with `python -m scripts.precompute_grid --start 2028-07-21` before going offline.
