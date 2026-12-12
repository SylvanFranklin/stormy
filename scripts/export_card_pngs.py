#!/usr/bin/env python3
"""Export Theme, Hospitality, and Voyage cards as individually named PNGs."""

from __future__ import annotations

import argparse
import csv
import re
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import NamedTuple


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_OUT = ROOT / "output" / "cards"
DECKS = ("theme", "hospitality", "voyage", "helen-year", "combat")
VOYAGE_SEASONS = ("winter", "spring", "summer", "autumn")


class Deck(NamedTuple):
    entrypoint: Path
    mode_input: str
    front_mode: str
    back_mode: str


DECK_CONFIG = {
    "theme": Deck(ROOT / "typst/outputs/theme.typ", "theme-mode", "cards", "card-back"),
    "hospitality": Deck(
        ROOT / "typst/outputs/hospitality.typ", "hospitality-mode", "cards", "card-back"
    ),
    "voyage": Deck(ROOT / "typst/outputs/voyage.typ", "voyage-mode", "cards", "card-backs"),
    "helen-year": Deck(
        ROOT / "typst/outputs/helen-year.typ", "helen-year-mode", "cards", "card-back"
    ),
    "combat": Deck(
        ROOT / "typst/outputs/combat-cards.typ", "combat-card-mode", "cards", "card-back"
    ),
}


def slug(value: str) -> str:
    value = value.strip().lower().replace("&", "and")
    return re.sub(r"-+", "-", re.sub(r"[^a-z0-9]+", "-", value).strip("-")) or "card"


def parse_count(value: str) -> int:
    return int(float(value)) if value.strip() else 0


def theme_names() -> list[str]:
    names: list[str] = []
    with (ROOT / "data/themes.csv").open(newline="", encoding="utf-8-sig") as source:
        for row in csv.DictReader(source):
            name = (row.get("NAME") or row.get("name") or "").strip()
            if name in {"OUTTAKES", "GRAND TOTAL"}:
                break
            names.extend([name] * parse_count(row.get("COUNT") or row.get("count") or ""))
    return names


def hospitality_names() -> list[str]:
    names: list[str] = []
    with (ROOT / "data/hospitality.csv").open(newline="", encoding="utf-8-sig") as source:
        for row in csv.DictReader(source):
            if not (row.get("body-text") or "").strip():
                continue
            name = (row.get("name") or "").strip()
            names.extend([name] * parse_count(row.get("count") or ""))
    return names


def voyage_names() -> list[str]:
    return [f"{season}-{priority:02d}" for season in VOYAGE_SEASONS for priority in range(1, 17)]


def helen_year_names() -> list[str]:
    names: list[str] = []
    with (ROOT / "data/helen-year-deck.csv").open(
        newline="", encoding="utf-8-sig"
    ) as source:
        for row in csv.DictReader(source):
            name = row["NAME"].strip()
            # Keep web paths stable when the printed titles are edited. Escape
            # cards share a title but have different hero-specific effects.
            if name in ("Helen Willing", "Helen Unwilling"):
                name = name.removeprefix("Helen ")
            elif name == "Helen Escapes":
                hero = next((i for i, hero in enumerate(("Menelaus", "Paris", "Odysseus", "Talthybius"), 1) if hero in row.get("TEXT", "")), None)
                if hero is None:
                    raise ValueError("Helen Escapes card has no recognized hero")
                name = f"Escape {hero}"
            names.extend([name] * parse_count(row.get("COUNT") or ""))
    return names


def combat_names() -> list[str]:
    names: list[str] = []
    with (ROOT / "data/combat-cards.csv").open(newline="", encoding="utf-8-sig") as source:
        for row in csv.DictReader(source):
            names.extend([row["NAME"].strip()] * parse_count(row.get("COUNT") or ""))
    return names


def front_names(deck: str) -> list[str]:
    return {
        "theme": theme_names,
        "hospitality": hospitality_names,
        "voyage": voyage_names,
        "helen-year": helen_year_names,
        "combat": combat_names,
    }[deck]()


def run_typst(deck: str, mode: str, output: Path, ppi: int) -> None:
    config = DECK_CONFIG[deck]
    subprocess.run(
        [
            "typst", "compile", "--root", str(ROOT), "--format", "png", "--ppi", str(ppi),
            "--input", f"{config.mode_input}={mode}", str(config.entrypoint), str(output),
        ],
        cwd=ROOT,
        check=True,
    )


def numbered_pngs(directory: Path, prefix: str) -> list[Path]:
    def page_number(path: Path) -> int:
        return int(path.stem.removeprefix(prefix + "-"))

    return sorted(directory.glob(f"{prefix}-*.png"), key=page_number)


def export_deck(deck: str, out_root: Path, ppi: int) -> int:
    config = DECK_CONFIG[deck]
    names = front_names(deck)
    destination = out_root / deck
    destination.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix=f"stormy-seas-{deck}-") as tmp:
        staging = Path(tmp)
        run_typst(deck, config.front_mode, staging / "front-{0p}.png", ppi)
        fronts = numbered_pngs(staging, "front")
        if len(fronts) != len(names):
            raise RuntimeError(f"{deck}: Typst produced {len(fronts)} fronts; expected {len(names)}")

        run_typst(deck, config.back_mode, staging / "back-{0p}.png", ppi)
        backs = numbered_pngs(staging, "back")
        expected_backs = 4 if deck == "voyage" else 1
        if len(backs) != expected_backs:
            raise RuntimeError(f"{deck}: Typst produced {len(backs)} backs; expected {expected_backs}")

        for old_png in destination.glob("*.png"):
            old_png.unlink()
        width = max(3, len(str(len(fronts))))
        for index, (source, name) in enumerate(zip(fronts, names), start=1):
            shutil.copy2(source, destination / f"{index:0{width}d}-{slug(name)}.png")
        if deck == "voyage":
            for source, season in zip(backs, VOYAGE_SEASONS):
                shutil.copy2(source, destination / f"back-{season}.png")
        else:
            shutil.copy2(backs[0], destination / "back.png")

    return len(names) + expected_backs


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("decks", nargs="*", choices=DECKS, default=list(DECKS))
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--ppi", type=int, default=300)
    args = parser.parse_args()
    decks = args.decks or list(DECKS)
    for deck in decks:
        count = export_deck(deck, args.out.resolve(), args.ppi)
        print(f"Exported {count} PNGs to {args.out.resolve() / deck}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
