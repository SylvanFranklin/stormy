#!/usr/bin/env python3
"""Compile all poker-card decks as duplex-ready 3x3 print-sheet PDFs."""

from __future__ import annotations

import subprocess
from pathlib import Path
from typing import NamedTuple


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_OUT = ROOT / "output" / "card-print"
DECKS = ("theme", "hospitality", "voyage", "helen-year", "combat")


class Deck(NamedTuple):
    entrypoint: Path
    mode_input: str
    print_mode: str


DECK_CONFIG = {
    "theme": Deck(ROOT / "typst/outputs/theme.typ", "theme-mode", "print"),
    "hospitality": Deck(
        ROOT / "typst/outputs/hospitality.typ", "hospitality-mode", "print"
    ),
    "voyage": Deck(ROOT / "typst/outputs/voyage.typ", "voyage-mode", "sheet"),
    "helen-year": Deck(
        ROOT / "typst/outputs/helen-year.typ", "helen-year-mode", "print"
    ),
    "combat": Deck(
        ROOT / "typst/outputs/combat-cards.typ", "combat-card-mode", "print"
    ),
}


def compile_deck(deck: str, out_dir: Path) -> Path:
    config = DECK_CONFIG[deck]
    output = out_dir / f"{deck}-print.pdf"
    subprocess.run(
        [
            "typst",
            "compile",
            "--root",
            str(ROOT),
            "--input",
            f"{config.mode_input}={config.print_mode}",
            str(config.entrypoint),
            str(output),
        ],
        cwd=ROOT,
        check=True,
    )
    return output


def main() -> int:
    out_dir = DEFAULT_OUT
    out_dir.mkdir(parents=True, exist_ok=True)
    for deck in DECKS:
        output = compile_deck(deck, out_dir)
        print(f"Compiled {deck}: {output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
