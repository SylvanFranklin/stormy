#!/usr/bin/env python3
"""Report gift-to-art mappings and duplicate asset use."""

from __future__ import annotations

import csv
import re
from collections import defaultdict
from pathlib import Path

DATA_DIR = Path("data")
ART_DIR = Path("art-low-res")

ART_ALIASES = {
    "uncommon-thorax": "thorax-uncommon",
    "canaanite-amphora-one": "canaanite-amphora-one",
    "amphora-one": "canaanite-amphora-one",
}

GIFT_ART_OVERRIDES = {
    "music-girls": "music-girls",
    "vessel-blue": "vessel-blue",
    "stand": "stand",
    "tripod-one": "tripod-one",
    "tripod-two": "tripod-two",
    "common-thorax": "thorax-common",
    "stone-scepter": "stone-scepter-handle",
    "baboons": "baboon",
    "jewelry": "gold-jewelry",
    "axe": "doubleaxe",
    "common-bow": "bow",
    "uncommon-bow": "bow",
    "uncommon-spear": "fancy-spear",
    "rope": "rope-1",
    "wheat": "wheatbarley",
    "ivory-raw": "ivory",
    "vessel-red": "vessel-red",
    "lekythion": "lekythion",
    "nepenthe": "nepenthe",
    "vessel-blue-two": "vessel-blue-two",
    "vessel-silver": "vessel-silver",
    "simple-cloth": "simple-cloth",
    "amphora-three": "amphora-three",
    "canaanite-amphora-one": "canaanite-amphora-one",
    "vessel-tall": "vessel-tall",
}


def slug(value: str) -> str:
    normalized = value.strip().lower().replace("&", "and")
    normalized = re.sub(r"[^a-z0-9]+", "-", normalized).strip("-")
    return re.sub(r"-+", "-", normalized)


def read_art_map() -> dict[tuple[str, str], str]:
    path = DATA_DIR / "art-map.csv"
    if not path.exists():
        return {}

    mappings: dict[tuple[str, str], str] = {}
    with path.open(newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            kind = row.get("kind", "")
            name = row.get("name", "")
            if kind and name:
                mappings[(slug(kind), slug(name))] = row.get("art", "").strip()
    return mappings


def gift_rows() -> list[dict[str, str]]:
    with (DATA_DIR / "gifts.csv").open(newline="", encoding="utf-8") as f:
        return [
            row
            for row in csv.DictReader(f)
            if row.get("Gift/Commod") in {"G", "U", "C", "O"}
        ]


def main() -> int:
    mappings = read_art_map()
    assets = {path.stem for path in ART_DIR.glob("*.png")}
    used_by: dict[str, list[str]] = defaultdict(list)
    missing_files: list[tuple[str, str, str]] = []
    blank_explicit: list[str] = []

    print("kind,name,source,art,exists")
    for row in gift_rows():
        name = row["name"]
        name_slug = slug(name)
        key = ("gift", name_slug)
        explicit = key in mappings
        override = GIFT_ART_OVERRIDES.get(name_slug)
        art = override or (mappings[key] if explicit else name_slug)
        source = "override" if override else ("explicit" if explicit else "fallback")

        if explicit and art == "":
            blank_explicit.append(name)
            exists = False
        else:
            art = ART_ALIASES.get(slug(art), slug(art))
            exists = art in assets
            used_by[art].append(name)
            if not exists:
                missing_files.append((name, source, art))

        print(f"gift,{name},{source},{art},{exists}")

    if blank_explicit:
        print("\nExplicit mappings with blank art:")
        for name in blank_explicit:
            print(f"- {name}")

    if missing_files:
        print("\nMissing art files:")
        for name, source, art in missing_files:
            print(f"- {name}: {art}.png ({source})")

    duplicates = {
        art: names
        for art, names in sorted(used_by.items())
        if len(names) > 1
    }
    if duplicates:
        print("\nDuplicate art use:")
        for art, names in duplicates.items():
            print(f"- {art}.png: {', '.join(names)}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
