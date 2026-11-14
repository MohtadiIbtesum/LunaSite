"""Build a self-contained x64 Windows ZIP from a frontend build and local data."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile

from backend.app.config import DEM_NAME, KERNEL_NAMES, ROOT

PYTHON_ARCHIVE_HASH = "ad4961a479dedbeb7c7d113253f8db1b1935586b73c27488712beec4f2c894e6"


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def files(directory):
    return sorted(path for path in directory.rglob("*") if path.is_file() and "__pycache__" not in path.parts)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("python_archive", type=Path, help="Official python-3.14.3-embed-amd64.zip")
    args = parser.parse_args()
    if (sys.platform != "win32" or sys.version_info[:2] != (3, 14) or
            "amd64" not in sys.version.lower()):
        parser.error("Run with 64-bit CPython 3.14 on Windows.")
    if sha256(args.python_archive) != PYTHON_ARCHIVE_HASH:
        parser.error("Python archive does not match the expected SHA-256.")

    output = ROOT / "distribution"
    output.mkdir(exist_ok=True)
    frontend = ROOT / "frontend/dist"
    raw = ROOT / "data/raw"
    manifest_path = raw / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    datasets = [raw / name for name in (*KERNEL_NAMES, DEM_NAME)]
    for path in datasets:
        if sha256(path) != manifest[path.name]["sha256"]:
            raise ValueError(f"Invalid dataset checksum for {path.name}")
    extras = [
        frontend / "index.html",
        ROOT / "data/processed/south-pole.png",
        ROOT / "DATA_SOURCES.md",
        ROOT / "MODEL_ASSUMPTIONS.md",
    ]
    for path in extras:
        if not path.is_file():
            raise FileNotFoundError(path)

    with TemporaryDirectory(dir=output) as directory:
        stage = Path(directory)
        runtime = stage / "runtime"
        with ZipFile(args.python_archive) as source:
            source.extractall(runtime)
        (runtime / "python314._pth").write_text("python314.zip\n.\n..\nLib/site-packages\nimport site\n", encoding="ascii")
        subprocess.run([
            sys.executable, "-m", "pip", "install", "--disable-pip-version-check", "--only-binary=:all:",
            "--no-compile", "--target", str(runtime / "Lib/site-packages"),
            "-r", str(ROOT / "backend/requirements.txt"),
        ], check=True)
        destination = stage / "LunaSite-Windows-x64.zip"
        with ZipFile(destination, "w", compression=ZIP_DEFLATED, compresslevel=3) as archive:
            def add(path, relative):
                archive.write(path, (Path("LunaSite") / relative).as_posix())

            for path in files(runtime):
                add(path, path.relative_to(stage))
            for folder in ("backend/app", "frontend/dist", "data/catalog"):
                for path in files(ROOT / folder):
                    add(path, path.relative_to(ROOT))
            for path in [*datasets, manifest_path, *extras[1:]]:
                add(path, path.relative_to(ROOT))
            for path in files(ROOT / "scripts/portable"):
                add(path, path.name)
            for name in ("react", "react-dom", "scheduler", "tailwindcss"):
                path = ROOT / "frontend/node_modules" / name / "LICENSE"
                add(path, f"licenses/{name}.txt")
        release = output / destination.name
        os.replace(destination, release)
    print(f"{release} ({release.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
