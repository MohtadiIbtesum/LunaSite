"""Download versioned NASA datasets into the ignored data cache."""
import argparse
import hashlib
import json
import os
import shutil
import tempfile
import time
from pathlib import Path
from urllib.request import Request, urlopen

from backend.app.config import DEM_NAME, RAW
from scripts.range_download import fetch_ranges

NAIF = "https://naif.jpl.nasa.gov/pub/naif/generic_kernels"
DATASETS = {
    "naif0012.tls": (f"{NAIF}/lsk/naif0012.tls", (b"KPL/LSK",), 1000),
    "de440s.bsp": (f"{NAIF}/spk/planets/de440s.bsp", (b"DAF/SPK",), 30_000_000),
    "moon_pa_de440_200625.bpc": (f"{NAIF}/pck/moon_pa_de440_200625.bpc", (b"DAF/PCK",), 11_000_000),
    "moon_de440_250416.tf": (f"{NAIF}/fk/satellites/moon_de440_250416.tf", (b"KPL/FK",), 4000),
    DEM_NAME: (f"https://pgda.gsfc.nasa.gov/data/LOLA_20mpp/{DEM_NAME}", (b"II*\x00", b"MM\x00*", b"II+\x00"), 150_000_000),
}


def describe(path, url, magic, minimum_bytes, expected_bytes=None):
    count = path.stat().st_size
    with path.open("rb") as stream:
        if count < minimum_bytes or (expected_bytes is not None and count != expected_bytes):
            raise ValueError("Unexpected file size")
        if not stream.read(8).startswith(magic):
            raise ValueError("Unexpected file signature")
        stream.seek(0)
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    return {"source_url": url, "bytes": count, "sha256": digest}


def cache_dataset(name, prior):
    url, magic, minimum_bytes = DATASETS[name]
    target = RAW / name
    if target.is_file():
        try:
            record = describe(target, url, magic, minimum_bytes)
            if prior is None or record == prior:
                return record
        except ValueError:
            pass
    for attempt in range(3):
        temporary = None
        try:
            with tempfile.NamedTemporaryFile(dir=RAW, suffix=".part", delete=False) as stream:
                temporary = Path(stream.name)
                agent = "LunaSite/0.1 scientific data pipeline"
                length = None
                if name == DEM_NAME:
                    head = Request(url, method="HEAD", headers={"User-Agent": agent})
                    with urlopen(head, timeout=20) as response:
                        if response.headers.get("Accept-Ranges") == "bytes":
                            length = response.headers.get("Content-Length")
                if length:
                    fetch_ranges(url, stream, int(length), agent)
                else:
                    request = Request(url, headers={"User-Agent": agent})
                    with urlopen(request, timeout=45) as response:
                        length = response.headers.get("Content-Length")
                        shutil.copyfileobj(response, stream, length=1024 * 1024)
            record = describe(temporary, url, magic, minimum_bytes, int(length) if length else None)
            os.replace(temporary, target)
            return record
        except (OSError, ValueError):
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)
        finally:
            if temporary is not None:
                temporary.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--kernels-only", action="store_true")
    args = parser.parse_args()
    RAW.mkdir(parents=True, exist_ok=True)
    manifest = RAW / "manifest.json"
    metadata = json.loads(manifest.read_text(encoding="utf-8")) if manifest.exists() else {}
    for name in DATASETS:
        if args.kernels_only and name == DEM_NAME:
            continue
        metadata[name] = cache_dataset(name, metadata.get(name))
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=RAW, delete=False) as stream:
            json.dump(metadata, stream, indent=2, sort_keys=True)
            stream.write("\n")
        os.replace(stream.name, manifest)
        print(f"{name}: {metadata[name]['bytes']:,} bytes")


if __name__ == "__main__":
    main()
