"""Fetch the open-source AWS CardDemo COBOL repository into data/raw/carddemo/.

Uses ``git clone --depth 1`` when ``git`` is available, and falls back to downloading
the GitHub main-branch zip archive using Python's stdlib (for minimal containers).
"""

from __future__ import annotations

import argparse
import io
import shutil
import subprocess
import urllib.request
import zipfile
from pathlib import Path

REPO_URL = "https://github.com/aws-samples/aws-mainframe-modernization-carddemo.git"
ZIP_URL = (
    "https://github.com/aws-samples/aws-mainframe-modernization-carddemo/archive/refs/heads/main.zip"
)
DEFAULT_DEST = Path(__file__).resolve().parent / "raw" / "carddemo"


def fetch(dest: Path = DEFAULT_DEST) -> Path:
    if dest.exists() and any(dest.iterdir()):
        print(f"CardDemo already present at {dest}")
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    if shutil.which("git"):
        subprocess.run(["git", "clone", "--depth", "1", REPO_URL, str(dest)], check=True)
        print(f"Cloned CardDemo to {dest}")
        return dest

    print(f"git not found; downloading archive from {ZIP_URL} ...")
    with urllib.request.urlopen(ZIP_URL, timeout=120) as resp:
        data = resp.read()
    with zipfile.ZipFile(io.BytesIO(data)) as zf:
        top = zf.namelist()[0].split("/", 1)[0]
        zf.extractall(dest.parent)
    extracted = dest.parent / top
    if extracted != dest:
        if dest.exists():
            shutil.rmtree(dest)
        extracted.rename(dest)
    print(f"Downloaded CardDemo to {dest}")
    return dest


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--dest", type=Path, default=DEFAULT_DEST)
    args = ap.parse_args()
    fetch(args.dest)


if __name__ == "__main__":
    main()
