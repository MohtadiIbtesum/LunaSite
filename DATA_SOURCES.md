# Data sources

- JPL NAIF [DE440s SPK](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/), lunar [DE440 orientation PCK](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/moon_pa_de440_200625.cmt), [2025 lunar frame kernel](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/fk/satellites/moon_de440_250416.tf), and [NAIF leap-second kernel](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/lsk/). The model uses the DE440 lunar ME frame variant aligned with DE421 ME.
- NASA GSFC [A New View of the Lunar South Pole from LOLA](https://pgda.gsfc.nasa.gov/products/90), Barker et al. The nominal 80 m/pixel elevation GeoTIFF covers 80–90° south, in DE421 Mean Earth coordinates and south-polar stereographic projection.
- Apollo lunar module locations use the [NASA NSSDCA LRO-derived coordinate catalog](https://nssdc.gsfc.nasa.gov/planetary/lunar/lunar_sites.html). Polar feature centers use the IAU/USGS Gazetteer. A named crater center serves as an exploration point.

These public NASA and USGS products are acquired from their publishers. Keep source attribution and review the agencies' terms before redistributing any products. The download cache records each source URL, actual byte count and locally measured SHA-256. A locally measured digest detects changes against an existing cache manifest. Publisher-signed hashes are unavailable in this workflow.

Candidate study coordinates come from the [NASA Lunar Surface Data Book, Rev A](https://ntrs.nasa.gov/citations/20230007818). These points are useful for comparisons and remain distinct from mission selections. Historical IM-1 and Blue Ghost positions cite the LROC landing-image products in the catalog.

The terrain file measured 189,158,392 bytes, SHA-256 `82030dcbdd7c4bb0c7d858e9b4b293b9f2cda5a543ba31ec0f42784bd6beee5a`. The downloader checks each partial-content response and assembles the body in byte order. This digest records the copy used for validation.

The 3D surface view uses NASA GSFC Blue Marble imagery by Reto Stöckli and Robert Simmon for the Earth texture. The underlying mosaic is illustrative and does not represent the current terrestrial weather or Earth rotation. [NASA Visible Earth product](https://visibleearth.nasa.gov/view.php?id=57752) · [Archived image](https://commons.wikimedia.org/wiki/File:Land_shallow_topo_2048.jpg)
