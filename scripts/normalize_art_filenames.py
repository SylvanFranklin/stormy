#!/usr/bin/env python3
"""Normalize art filenames to lowercase kebab-case without overwriting files."""



from __future__ import annotations

import argparse
import re
from pathlib import Path

ART_DIRS = (Path("art"), Path("art-low-res"))


def slug(value: str) -> str:
    normalized = value.strip().lower().replace("&", "and")
    normalized = re.sub(r"[^a-z0-9]+", "-", normalized).strip("-")
    return re.sub(r"-+", "-", normalized)


def planned_renames(paths: list[Path]) -> list[tuple[Path, Path]]:
    renames: list[tuple[Path, Path]] = []
    targets: dict[Path, Path] = {}

    for source in paths:
        target = source.with_name(f"{slug(source.stem)}{source.suffix.lower()}")
        if source == target:
            continue
        if target in targets:
            raise SystemExit(f"Collision: {source} and {targets[target]} both normalize to {target}")
        if target.exists():
            raise SystemExit(f"Refusing to overwrite existing file: {source} -> {target}")
        targets[target] = source
        renames.append((source, target))

    return renames


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true", help="rename files; otherwise only print the plan")
    args = parser.parse_args()

    all_renames: list[tuple[Path, Path]] = []
    for directory in ART_DIRS:
        paths = sorted(directory.glob("*.png"))
        renames = planned_renames(paths)
        all_renames.extend(renames)

    for source, target in all_renames:
        print(f"{source} -> {target}")

    if args.apply:
        for source, target in all_renames:
            source.rename(target)
        print(f"Renamed {len(all_renames)} file(s)")
    else:
        print(f"Would rename {len(all_renames)} file(s); rerun with --apply to apply")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
