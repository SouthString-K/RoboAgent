"""Build the integrity list for the opt-in, browser-local copy of the showcase."""

import hashlib
import json
import sys
from pathlib import Path


def pack(site):
    files = []
    for item in sorted(site.rglob("*")):
        path = item.relative_to(site)
        if not item.is_file() or path.parts[0] == "present" or item.name.startswith("."):
            continue
        # file:// uses these embedded copies instead of fetching individual binaries.
        if path.as_posix() == "assets/offline-data.js":
            continue
        if item.is_symlink():
            raise ValueError(f"Unexpected symlink: {path}")
        digest = hashlib.sha256(item.read_bytes()).hexdigest()
        files.append([path.as_posix(), item.stat().st_size, digest])
    version = hashlib.sha256(json.dumps(files).encode()).hexdigest()[:16]
    target = site / "present" / "files.json"
    target.write_text(json.dumps({"version": version, "files": files}) + "\n")
    print(f"{version}: {len(files)} files, {sum(f[1] for f in files):,} bytes")


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[1]
    default = root / ("spatial" if (root / "spatial").is_dir() else "dist")
    pack(Path(sys.argv[1]) if len(sys.argv) > 1 else default)
