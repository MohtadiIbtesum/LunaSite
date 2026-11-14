import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RAW = Path(os.getenv("LUNASITE_DATA_DIR", ROOT / "data" / "raw")).resolve()
PROCESSED = Path(os.getenv("LUNASITE_PROCESSED_DIR", ROOT / "data" / "processed")).resolve()
MOON_RADIUS_KM = 1737.4
FRAME = "MOON_ME_DE440_ME421"
KERNEL_NAMES = ("naif0012.tls", "de440s.bsp", "moon_pa_de440_200625.bpc", "moon_de440_250416.tf")
DEM_NAME = "LDEM_80S_80MPP_ADJ.TIF"
