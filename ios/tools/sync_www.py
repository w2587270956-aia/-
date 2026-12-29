#!/usr/bin/env python3
"""同步仓库根目录的网页资源到 iOS App 的 www 目录。"""
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parents[2]
DEST = ROOT / "ios" / "RenmaiShouji" / "www"
FILES = ["index.html", "about.html"]
DIRS = ["css", "js"]


def main():
    if DEST.exists():
        shutil.rmtree(DEST)
    DEST.mkdir(parents=True, exist_ok=True)
    for name in FILES:
        shutil.copy2(ROOT / name, DEST / name)
    for name in DIRS:
        shutil.copytree(ROOT / name, DEST / name)
    count = sum(1 for p in DEST.rglob("*") if p.is_file())
    print(f"synced {count} web files to {DEST}")


if __name__ == "__main__":
    main()
